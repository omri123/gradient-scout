import { isExtrapolated } from '../engine/fit';
import { peakWidth, predict, type Prediction } from '../engine/resolution';
import { elute, lssAt } from '../engine/retention';
import type { GradientPoint, RunConditions } from '../engine/types';
import type { Analysis } from './analyse';

/** A method to evaluate: a linear gradient, with an optional extra corner in between. */
export interface Conditions {
  /** %B */
  start: number;
  /** %B */
  end: number;
  /** min */
  tG: number;
  /** °C */
  temperature: number;
  /** Optional corner between start and end: minutes and %B. */
  step?: { t: number; b: number };
}

export type MapAxis = 'end' | 'start' | 'temperature';

export const programOf = (c: Conditions): GradientPoint[] => [
  { t: 0, phi: c.start / 100 },
  ...(c.step ? [{ t: c.step.t, phi: c.step.b / 100 }] : []),
  { t: c.tG, phi: c.end / 100 },
];

export const runOf = (a: Analysis, c: Conditions): RunConditions => ({
  program: programOf(c),
  t0: a.t0,
  tD: a.tD,
  temperature: c.temperature,
});

export interface RunPrediction extends Prediction {
  /** Time at which the last peak has fully eluted. */
  runTime: number;
  /** Indices into analysis.fitted of compounds predicted outside the scouted range. */
  extrapolated: number[];
}

export interface Evaluated extends RunPrediction {
  conditions: Conditions;
}

export const evaluate = (a: Analysis, conditions: Conditions): Evaluated => ({
  ...predictRun(a, runOf(a, conditions)),
  conditions,
});

/** Predicts every fitted compound for any gradient program. */
export function predictRun(a: Analysis, run: RunConditions): RunPrediction {
  const prediction = predict(
    a.fitted.map((c) => c.fit.model),
    run,
    a.plates,
  );
  const last = prediction.peaks[prediction.peaks.length - 1];
  const scoutT = a.runs.map((r) => r.temperature);
  const outsideT = a.thermal
    ? run.temperature < Math.min(...scoutT) - 5 || run.temperature > Math.max(...scoutT) + 5
    : false;
  return {
    ...prediction,
    runTime: last ? last.tR + last.width / 2 : 0,
    extrapolated: a.fitted.flatMap((c, i) => {
      const { logKw, S } = lssAt(c.fit.model, run.temperature);
      return outsideT || isExtrapolated(c.fit, elute(logKw, S, run).phiE) ? [i] : [];
    }),
  };
}

/** Peaks later than this are treated as staying on the column. */
export const horizon = (a: Analysis, c: Conditions): number => 3 * (c.tG + a.tD + a.t0);

/** Same as evaluate, but only what a map cell needs, without allocating per peak. */
function quick(
  a: Analysis,
  conditions: Conditions,
  scratch: Scratch,
): { rs: number; first: number; end: number; extrapolated: boolean } {
  const run = runOf(a, conditions);
  const { t, w, order } = scratch;
  let extrapolated = false;
  let end = 0;
  let first = Infinity;
  a.fitted.forEach((c, i) => {
    const { logKw, S } = lssAt(c.fit.model, conditions.temperature);
    const e = elute(logKw, S, run);
    t[i] = e.tR;
    w[i] = peakWidth(a.plates, a.t0, e.kE);
    order[i] = i;
    end = Math.max(end, e.tR + w[i]! / 2);
    first = Math.min(first, e.tR);
    if (!extrapolated && isExtrapolated(c.fit, e.phiE)) extrapolated = true;
  });
  order.sort((x, y) => (t[x] === t[y] ? 0 : t[x]! - t[y]!));
  let rs = Infinity;
  for (let i = 1; i < order.length; i++) {
    const x = order[i - 1]!;
    const y = order[i]!;
    const pair = (2 * (t[y]! - t[x]!)) / (w[x]! + w[y]!);
    rs = Math.min(rs, Number.isNaN(pair) ? 0 : pair); // as resolution() does
  }
  return { rs, first, end, extrapolated };
}
interface Scratch {
  t: Float64Array;
  w: Float64Array;
  order: Int32Array;
}
const scratchFor = (a: Analysis): Scratch => {
  const n = a.fitted.length;
  return { t: new Float64Array(n), w: new Float64Array(n), order: new Int32Array(n) };
};

export interface Ranges {
  tG: [number, number];
  start: [number, number];
  end: [number, number];
  temperature: [number, number];
}

/** The region worth exploring, derived from the scouting runs. */
export function rangesFor(a: Analysis): Ranges {
  const ramps = a.runs.map((r) => {
    const p = r.program;
    const first = p.findIndex((q, i) => i > 0 && q.phi !== p[i - 1]!.phi);
    const from = p[Math.max(0, first - 1)]!;
    const peak = p.reduce((m, q) => (q.phi > m.phi ? q : m));
    return { tG: Math.max(0.1, peak.t - from.t), start: 100 * p[0]!.phi, end: 100 * peak.phi };
  });
  // Runs at constant %B say nothing about a sensible gradient time, so fall back to a common range.
  const tGs = ramps.filter((r) => r.end > r.start).map((r) => r.tG);
  if (tGs.length === 0) tGs.push(10, 45);
  const start = Math.min(...ramps.map((r) => r.start));
  const end = Math.max(...ramps.map((r) => r.end));
  const T = a.runs.map((r) => r.temperature);
  return {
    tG: [round(0.6 * Math.min(...tGs)), round(1.4 * Math.max(...tGs))],
    start: [Math.max(0, start - 5), Math.max(start, Math.min(start + 25, end - 20))],
    end: [Math.min(end, start + 30), end],
    temperature: [Math.min(...T), Math.max(...T)],
  };
}
const round = (v: number): number => Number(v.toPrecision(2));

export const defaultConditions = (a: Analysis): Conditions => {
  const r = rangesFor(a);
  const T = r.temperature;
  return {
    start: Math.min(...a.runs.map((q) => 100 * q.program[0]!.phi)),
    end: r.end[1],
    tG: Number(Math.sqrt((r.tG[0] / 0.6) * (r.tG[1] / 1.4)).toPrecision(2)),
    temperature: Math.round((T[0] + T[1]) / 2),
  };
};

export interface ResolutionMap {
  axis: MapAxis;
  xs: number[];
  ys: number[];
  /** Row by row: rs[y * xs.length + x]. */
  rs: number[];
  extrapolated: boolean[];
}

const grid = ([lo, hi]: [number, number], n: number): number[] =>
  n === 1 || lo === hi ? [lo] : Array.from({ length: n }, (_, i) => lo + ((hi - lo) * i) / (n - 1));

export function resolutionMap(
  a: Analysis,
  at: Conditions,
  axis: MapAxis,
  nx = 45,
  ny = 30,
): ResolutionMap {
  const ranges = rangesFor(a);
  const xs = grid(ranges.tG, nx);
  const ys = grid(ranges[axis], ny);
  const scratch = scratchFor(a);
  const { step: _, ...linear } = at;
  const cells = ys.flatMap((y) => xs.map((tG) => quick(a, { ...linear, tG, [axis]: y }, scratch)));
  return {
    axis,
    xs,
    ys,
    rs: cells.map((c) => c.rs),
    extrapolated: cells.map((c) => c.extrapolated),
  };
}

export interface Suggestion {
  kind: 'fastest' | 'best' | 'step';
  result: Evaluated;
  /** Lowest critical resolution when each setting is moved slightly. */
  worstRs: number;
  meetsTarget: boolean;
}

/**
 * Looks for the shortest linear gradient that keeps the critical resolution at the target even when
 * each setting is off by a little (5% in gradient time, 1 %B, 1 °C), and for the most resolving one.
 * Conditions where every peak stays inside the scouted range are preferred.
 */
export function suggest(a: Analysis, target: number): Suggestion[] {
  if (a.fitted.length < 2) return [];
  const r = rangesFor(a);
  const scratch = scratchFor(a);
  const all: { c: Conditions; rs: number; first: number; end: number; extrapolated: boolean }[] =
    [];
  for (const temperature of grid(r.temperature, a.thermal ? 5 : 1)) {
    for (const start of grid(r.start, 7)) {
      for (const end of grid(r.end, 7)) {
        if (end <= start) continue;
        for (const tG of grid(r.tG, 24)) {
          const c = {
            start: tidy(start),
            end: tidy(end),
            tG: Number(tG.toPrecision(3)),
            temperature: tidy(temperature),
          };
          all.push({ c, ...quick(a, c, scratch) });
        }
      }
    }
  }
  if (all.length === 0) return [];
  // Narrow to conventional, well-supported conditions, skipping any step that would leave nothing:
  // inside the scouted range; first peak at k of about 1 or more, clear of the dead time; and the
  // last peak out before the gradient ends, rather than in the hold after it.
  let pool = all;
  for (const keep of [
    (x: (typeof all)[number]) => !x.extrapolated,
    (x: (typeof all)[number]) => x.first >= 2 * a.t0,
    (x: (typeof all)[number]) => x.end <= x.c.tG + a.tD + a.t0,
  ]) {
    const kept = pool.filter(keep);
    if (kept.length > 0) pool = kept;
  }
  const worst = (c: Conditions) => worstCase(a, c, scratch);
  const make = (kind: Suggestion['kind'], c: Conditions, w: number) =>
    suggestion(a, kind, c, w, target);

  const best = [...pool]
    .sort((x, y) => y.rs - x.rs)
    .slice(0, 60)
    .map((x) => ({ c: x.c, w: worst(x.c) }))
    .reduce((m, x) => (x.w > m.w ? x : m));
  const fastest = [...pool]
    .filter((x) => x.rs >= target)
    .sort((x, y) => x.end - y.end)
    .find((x) => worst(x.c) >= target);

  const out = [make('best', best.c, best.w)];
  if (fastest) out.unshift(make('fastest', fastest.c, worst(fastest.c)));
  return out;
}

/** Lowest critical resolution over small errors in each setting. */
function worstCase(a: Analysis, c: Conditions, scratch: Scratch): number {
  const clamp = (b: number) => Math.min(100, Math.max(0, b));
  const variants: Conditions[] = [c];
  for (const s of [-1, 1]) {
    const stretch = 1 + 0.05 * s;
    variants.push({
      ...c,
      tG: c.tG * stretch,
      ...(c.step && { step: { ...c.step, t: c.step.t * stretch } }),
    });
    variants.push({ ...c, start: clamp(c.start + s) }, { ...c, end: clamp(c.end + s) });
    if (c.step) variants.push({ ...c, step: { ...c.step, b: clamp(c.step.b + s) } });
    if (a.thermal) variants.push({ ...c, temperature: c.temperature + s });
  }
  return Math.min(...variants.map((v) => quick(a, v, scratch).rs));
}

const suggestion = (
  a: Analysis,
  kind: Suggestion['kind'],
  c: Conditions,
  worstRs: number,
  target: number,
): Suggestion => ({
  kind,
  result: evaluate(a, c),
  worstRs,
  meetsTarget: worstRs >= target,
});

/**
 * Looks for a gradient with one change of slope that clearly beats the linear suggestions: at least
 * 10% shorter when a linear gradient already meets the target, otherwise at least 0.2 better in
 * resolution. Returns null when the extra step is not worth it.
 */
export function suggestStep(
  a: Analysis,
  target: number,
  linear: readonly Suggestion[],
): Suggestion | null {
  const base = linear[0];
  if (!base) return null;
  const r = rangesFor(a);
  const scratch = scratchFor(a);
  const T = base.result.conditions.temperature;
  const found: { c: Conditions; rs: number; end: number }[] = [];
  for (const start of grid(r.start, 5)) {
    for (const end of grid(r.end, 4)) {
      if (end <= start) continue;
      for (const tG of grid(r.tG, 14)) {
        for (const share of [0.2, 0.35, 0.5, 0.65, 0.8]) {
          for (const rise of [0.1, 0.25, 0.4, 0.6, 0.75, 0.9]) {
            const c: Conditions = {
              start: tidy(start),
              end: tidy(end),
              tG: Number(tG.toPrecision(3)),
              temperature: T,
              step: {
                t: Number((share * tG).toPrecision(3)),
                b: tidy(start + rise * (end - start)),
              },
            };
            const q = quick(a, c, scratch);
            if (q.extrapolated || q.first < 2 * a.t0 || q.end > c.tG + a.tD + a.t0) continue;
            found.push({ c, rs: q.rs, end: q.end });
          }
        }
      }
    }
  }
  if (base.meetsTarget) {
    const limit = 0.9 * base.result.runTime;
    const hit = found
      .filter((x) => x.rs >= target && x.end <= limit)
      .sort((x, y) => x.end - y.end)
      .find((x) => worstCase(a, x.c, scratch) >= target);
    return hit ? suggestion(a, 'step', hit.c, worstCase(a, hit.c, scratch), target) : null;
  }
  const top = found
    .sort((x, y) => y.rs - x.rs)
    .slice(0, 60)
    .map((x) => ({ c: x.c, w: worstCase(a, x.c, scratch) }))
    .reduce<{ c: Conditions; w: number } | null>((m, x) => (!m || x.w > m.w ? x : m), null);
  return top && top.w >= base.worstRs + 0.2 ? suggestion(a, 'step', top.c, top.w, target) : null;
}

const tidy = (v: number): number => Math.round(v);
