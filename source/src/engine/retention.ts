import type { GradientPoint, GradientProgram, RetentionModel, RunConditions } from './types';

const LN10 = Math.LN10;

/** LSS parameters at one temperature. */
export function lssAt(model: RetentionModel, temperature: number): { logKw: number; S: number } {
  const dT = temperature - model.tRef;
  return { logKw: model.logKw + model.dLogKw * dT, S: model.S + model.dS * dT };
}

/** Composition the pump delivers at time t. */
export function phiAt(program: GradientProgram, t: number): number {
  const first = program[0] as GradientPoint;
  if (t <= first.t) return first.phi;
  for (let i = 1; i < program.length; i++) {
    const b = program[i] as GradientPoint;
    if (t <= b.t) {
      const a = program[i - 1] as GradientPoint;
      return b.t === a.t ? b.phi : a.phi + ((b.phi - a.phi) * (t - a.t)) / (b.t - a.t);
    }
  }
  return (program[program.length - 1] as GradientPoint).phi;
}

export interface Elution {
  /** Retention time, min. */
  tR: number;
  /** Retention factor in the mobile phase that carries the band out of the column. */
  kE: number;
  /** Composition at the band as it leaves the column. */
  phiE: number;
  /** Which part of the program the band left in. */
  where: 'before-gradient' | 'in-gradient' | 'after-gradient';
}

/**
 * Solves the gradient migration integral (Snyder & Dolan, High-Performance Gradient Elution, 2007)
 *
 *     integral from 0 to t' of dt / k(phi_in(t)) = t0,   tR = t' + t0
 *
 * where phi_in(t) is the composition at the column inlet: the pump program delayed by tD.
 * For an LSS solute the integral over a linear segment is elementary, so each segment is integrated
 * and inverted exactly. That covers the dwell, holds, any number of segments and the final hold,
 * without step-size error. tests/unit/retention.test.ts checks it against an independent ODE solution.
 */
export function elute(logKw: number, S: number, run: RunConditions): Elution {
  const { program, t0, tD } = run;
  const first = program[0] as GradientPoint;
  let remaining = t0;
  let t = 0;

  const finish = (dt: number, phi: number, where: Elution['where']): Elution => ({
    tR: t + dt + t0,
    kE: 10 ** (logKw - S * phi),
    phiE: phi,
    where,
  });

  // The column sees the starting composition until the first program corner arrives.
  const lead = tD + first.t;
  const kStart = 10 ** (logKw - S * first.phi);
  if (lead / kStart >= remaining) return finish(remaining * kStart, first.phi, 'before-gradient');
  remaining -= lead / kStart;
  t = lead;

  const lastRamp = lastRampIndex(program);
  let moving = false;
  for (let i = 1; i < program.length; i++) {
    const a = program[i - 1] as GradientPoint;
    const b = program[i] as GradientPoint;
    const duration = b.t - a.t;
    if (duration <= 0) continue;
    if (b.phi !== a.phi) moving = true;
    const where = !moving ? 'before-gradient' : i > lastRamp ? 'after-gradient' : 'in-gradient';
    const lnKa = LN10 * (logKw - S * a.phi);
    const x = LN10 * S * (b.phi - a.phi); // ln(ka / kb)
    const flat = Math.abs(x) < 1e-12;
    // Migration in this segment, as (1/kb - 1/ka) * duration / x. Written with expm1 so that shallow
    // ramps keep their precision; the other form avoids 0 * infinity for extreme parameters.
    const area = flat
      ? duration * Math.exp(-lnKa)
      : Math.abs(x) < 1
        ? duration * Math.exp(-lnKa) * (Math.expm1(x) / x)
        : (duration * (Math.exp(x - lnKa) - Math.exp(-lnKa))) / x;
    if (area >= remaining) {
      const rate = x / duration;
      const dt = flat
        ? remaining * Math.exp(lnKa)
        : rate > 0 && lnKa > 300
          ? (Math.log(rate * remaining) + lnKa) / rate // log1p(y) = ln y for huge y
          : Math.log1p(rate * remaining * Math.exp(lnKa)) / rate;
      return finish(dt, a.phi + ((b.phi - a.phi) * dt) / duration, where);
    }
    remaining -= area;
    t += duration;
  }

  const last = program[program.length - 1] as GradientPoint;
  return finish(
    remaining * 10 ** (logKw - S * last.phi),
    last.phi,
    moving ? 'after-gradient' : 'before-gradient',
  );
}

function lastRampIndex(program: GradientProgram): number {
  for (let i = program.length - 1; i > 0; i--) {
    if ((program[i] as GradientPoint).phi !== (program[i - 1] as GradientPoint).phi) return i;
  }
  return 0;
}

export function eluteModel(model: RetentionModel, run: RunConditions): Elution {
  const { logKw, S } = lssAt(model, run.temperature);
  return elute(logKw, S, run);
}

/** Closed form for one linear gradient with no migration during the dwell. Used as a test oracle. */
export function closedFormTR(p: {
  k0: number;
  S: number;
  dPhi: number;
  tG: number;
  t0: number;
  tD: number;
}): number {
  const b = (p.t0 * p.dPhi * p.S) / p.tG;
  return (p.t0 / b) * Math.log10(LN10 * p.k0 * b + 1) + p.t0 + p.tD;
}
