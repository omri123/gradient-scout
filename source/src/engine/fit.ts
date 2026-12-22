import { levenbergMarquardt } from './lm';
import { elute, eluteModel } from './retention';
import type { RetentionModel, RunConditions } from './types';

export interface Observation {
  run: RunConditions;
  tR: number;
}

export type FitWarning =
  | 'not-retained'
  | 'no-gradient-information'
  | 'poor-fit'
  | 'unusual-S'
  | 'ambiguous'
  | 'weakly-retained'
  | 'exact-fit';

export interface FitResult {
  model: RetentionModel;
  /** Fitted minus measured retention time per observation, min. */
  residuals: number[];
  /** Root-mean-square of the relative residuals, %. */
  rmsPercent: number;
  /** Lowest and highest composition at which the compound left the column in the fitted runs. */
  phiRange: [number, number];
  warnings: FitWarning[];
}

/** Fits worse than this are flagged. Practice treats about 2% on tR as the limit; see METHODS.md. */
export const POOR_FIT_PERCENT = 1;

const STARTS_S = [1.5, 3, 5, 8, 14, 25, 50, 100];
const LOG_K_MIN = -6;
const LOG_K_MAX = 120;

/** log kw that reproduces one retention time at a given S. tR rises monotonically with log kw. */
function logKwForTime(S: number, obs: Observation): number {
  let lo = LOG_K_MIN;
  let hi = LOG_K_MAX;
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2;
    if (elute(mid, S, obs.run).tR < obs.tR) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/**
 * Fits the LSS model to retention times from two or more runs by least squares on relative error.
 * With runs at two or more temperatures (and four or more runs), log kw and S also get a slope in T.
 *
 * The fit works on log k at a composition near elution instead of log kw, because log kw and S are
 * almost perfectly correlated when extrapolated to pure water.
 */
export function fitCompound(
  observations: readonly Observation[],
  opts: { useTemperature?: boolean } = {},
): FitResult {
  if (observations.length < 2)
    throw new Error('A compound needs retention times from at least two runs.');
  const temperatures = observations.map((o) => o.run.temperature);
  const tRef = temperatures.reduce((a, b) => a + b, 0) / temperatures.length;
  const thermal = opts.useTemperature === true;
  if (thermal && (observations.length < 4 || new Set(temperatures).size < 2)) {
    throw new Error('A temperature model needs at least four runs at two or more temperatures.');
  }

  const first = observations[0] as Observation;
  const phiRef =
    observations.reduce((s, o) => s + elute(logKwForTime(5, o), 5, o.run).phiE, 0) /
    observations.length;
  const toModel = (x: number[]): RetentionModel => {
    const [logKref = 0, S = 0, dLogKref = 0, dS = 0] = x;
    return { logKw: logKref + S * phiRef, S, dLogKw: dLogKref + dS * phiRef, dS, tRef };
  };
  const residuals = (x: number[]) => {
    const m = toModel(x);
    return observations.map((o) => (eluteModel(m, o.run).tR - o.tR) / o.tR);
  };

  const solutions = STARTS_S.map((S) => {
    const logKref = logKwForTime(S, first) - S * phiRef;
    return levenbergMarquardt(residuals, thermal ? [logKref, S, 0, 0] : [logKref, S]);
  }).filter((s) => Number.isFinite(s.cost) && (s.x[1] as number) > 0);
  const best = solutions.reduce<(typeof solutions)[number] | undefined>((a, b) => {
    if (!a || b.cost < a.cost - 1e-12) return b;
    // Equally good: prefer the S nearer the usual small-molecule value (about 4-5).
    if (Math.abs(b.cost - a.cost) <= 1e-12 && Math.abs(b.x[1]! - 5) < Math.abs(a.x[1]! - 5))
      return b;
    return a;
  }, undefined);
  if (!best) throw new Error('No LSS model reproduces these retention times.');

  const model = toModel(best.x);
  const rel = residuals(best.x);
  const rmsPercent = 100 * Math.sqrt(rel.reduce((s, v) => s + v * v, 0) / rel.length);
  const elutions = observations.map((o) => eluteModel(model, o.run));
  const phiRange: [number, number] = [
    Math.min(...elutions.map((e) => e.phiE)),
    Math.max(...elutions.map((e) => e.phiE)),
  ];
  const warnings: FitWarning[] = [];
  if (observations.some((o) => o.tR <= o.run.t0 * 1.05)) warnings.push('not-retained');
  if (elutions.filter((e) => e.where === 'in-gradient').length < 2)
    warnings.push('no-gradient-information');
  if (observations.some((o) => startK(model, o.run) < 10)) warnings.push('weakly-retained');
  if (rmsPercent > POOR_FIT_PERCENT) warnings.push('poor-fit');
  if (model.S < 1.5 || model.S > 20) warnings.push('unusual-S');
  if (
    solutions.some(
      (s) => s.cost <= best.cost + 1e-10 && Math.abs(s.x[1]! - model.S) > 0.05 * model.S,
    )
  ) {
    warnings.push('ambiguous');
  }
  if (observations.length === best.x.length) warnings.push('exact-fit');

  return {
    model,
    residuals: rel.map((v, i) => v * (observations[i] as Observation).tR),
    rmsPercent,
    phiRange,
    warnings,
  };
}

const startK = (m: RetentionModel, run: RunConditions): number =>
  10 **
  (m.logKw +
    m.dLogKw * (run.temperature - m.tRef) -
    (m.S + m.dS * (run.temperature - m.tRef)) * run.program[0]!.phi);

/**
 * True when a prediction has the compound leaving the column at a composition clearly outside the
 * ones seen in the scouting runs: by more than a quarter of their span. The LSS line is only an
 * approximation of a curve, so this, more than the gradient time itself, is where predictions go
 * wrong. docs/VALIDATION.md shows the effect on measured data.
 */
export function isExtrapolated(fit: Pick<FitResult, 'phiRange'>, phiE: number): boolean {
  const [lo, hi] = fit.phiRange;
  const margin = 0.25 * (hi - lo) + 1e-9;
  return phiE < lo - margin || phiE > hi + margin;
}
