import { assign, FORBIDDEN, GENERIC, key } from '../engine/match';
import { resolution } from '../engine/resolution';
import type { RunConditions } from '../engine/types';
import type { Peak } from '../io/peakTable';
import { FWHM_TO_BASELINE, type Analysis } from './analyse';
import { predictRun } from './explore';
import { NOT_FOUND, type Check, type Project } from './project';

/** How a measured peak was tied to a compound. */
export type MatchedBy = 'name' | 'time' | 'hand';

export interface ComparedPeak {
  /** Index into analysis.compounds, which is also the index into project.compounds. */
  compound: number;
  name: string;
  /** Predicted retention time, min, and baseline width. */
  tR: number;
  width: number;
  extrapolated: boolean;
  matchedBy: MatchedBy | null;
  /** Index into the measured peak table, or null when the peak was not found. */
  peak: number | null;
  measuredTR: number | null;
  /** Baseline width, min. */
  measuredWidth: number | null;
  /** Measured minus predicted, as % of measured. */
  errorPercent: number | null;
}

export interface CriticalPair {
  rs: number;
  /** Compound indices, in order of elution. */
  pair: [number, number];
}

export interface Comparison {
  /** Every fitted compound, in predicted order of elution. */
  rows: ComparedPeak[];
  /** Measured peaks that belong to no compound. */
  extra: number[];
  medianError: number | null;
  largestError: number | null;
  /** Median of measured / predicted baseline width. */
  widthRatio: number | null;
  /**
   * Critical resolution over the peaks found in the run, so that both numbers are about the same
   * compounds. The measured one needs a width for each of them.
   */
  predicted: CriticalPair | null;
  measured: CriticalPair | null;
  /** Whether the found peaks came out in the predicted order. */
  sameOrder: boolean;
  /** All errors have the same sign and are not negligible: typical of a wrong dwell or dead time. */
  shifted: boolean;
  /** The run repeats a scouting run, so it says little about predictions. */
  repeatsScouting: boolean;
  /** The models describe another temperature than that of the run. */
  otherTemperature: boolean;
}

/** Peaks further than this from the prediction, as a fraction of it, are left for the user. */
const FARTHEST = 0.3;

/**
 * Ties measured peaks to compounds. The user's own choices come first, then equal names, and the
 * rest go to the nearest predicted time, with peak area (when given) as a second clue.
 */
function matchPeaks(
  rows: readonly { compound: number; tR: number; name: string; areaShare: number | null }[],
  peaks: readonly Peak[],
  picks: Check['picks'],
): Map<number, { peak: number; by: MatchedBy }> {
  const out = new Map<number, { peak: number; by: MatchedBy }>();
  const free = new Set(peaks.map((_, i) => i));
  const take = (compound: number, peak: number, by: MatchedBy) => {
    out.set(compound, { peak, by });
    free.delete(peak);
  };
  for (const r of rows) {
    const pick = picks[r.compound] ?? null;
    if (pick !== null && free.has(pick)) take(r.compound, pick, 'hand');
  }
  const open = () =>
    rows.filter((r) => (picks[r.compound] ?? null) === null && !out.has(r.compound));
  for (const r of open()) {
    if (GENERIC.test(r.name)) continue;
    const hits = [...free].filter((i) => key(peaks[i]!.name) === key(r.name));
    if (hits.length === 1) take(r.compound, hits[0]!, 'name');
  }
  const total = peaks.reduce((s, p) => s + (p.area ?? 0), 0);
  const left = open();
  const candidates = [...free];
  const cost = left.map((r) =>
    candidates.map((i) => {
      const p = peaks[i]!;
      const off = Math.abs(p.tR - r.tR) / r.tR;
      if (!(off <= FARTHEST)) return FORBIDDEN; // also a compound that never elutes
      // Two real names that differ are two different compounds.
      if (!GENERIC.test(r.name) && !GENERIC.test(p.name)) return FORBIDDEN;
      const area =
        r.areaShare && p.area && total > 0 ? Math.abs(Math.log(p.area / total / r.areaShare)) : 0;
      return 20 * off + area;
    }),
  );
  assign(cost).forEach((j, n) => {
    if (j !== null && cost[n]![j]! < FORBIDDEN) take(left[n]!.compound, candidates[j]!, 'time');
  });
  return out;
}

export function compare(a: Analysis, p: Project, check: Check): Comparison {
  const run: RunConditions = {
    program: check.program.map((q) => ({ t: q.t, phi: q.b / 100 })),
    t0: a.t0,
    tD: a.tD,
    temperature: check.temperature,
  };
  const prediction = predictRun(a, run);
  const predicted = prediction.peaks.map((k) => {
    const c = a.fitted[k.index]!;
    return {
      compound: a.compounds.indexOf(c),
      name: c.name,
      areaShare: c.areaShare,
      tR: k.tR,
      width: k.width,
      extrapolated: prediction.extrapolated.includes(k.index),
    };
  });
  const matches = matchPeaks(predicted, check.peaks, check.picks);
  const toBaseline = p.widthKind === 'half-height' ? FWHM_TO_BASELINE : 1;

  const rows = predicted.map(({ areaShare: _, ...r }): ComparedPeak => {
    const m = matches.get(r.compound);
    const found = m && check.peaks[m.peak]!;
    return {
      ...r,
      matchedBy: m?.by ?? (check.picks[r.compound] === NOT_FOUND ? 'hand' : null),
      peak: m?.peak ?? null,
      measuredTR: found?.tR ?? null,
      measuredWidth: found?.width ? found.width * toBaseline : null,
      errorPercent: found ? (100 * (found.tR - r.tR)) / found.tR : null,
    };
  });

  const found = rows.filter((r) => r.measuredTR !== null);
  const used = new Set(found.map((r) => r.peak));
  const errors = found.map((r) => r.errorPercent!);
  const sizes = errors.map(Math.abs);
  const measuredOrder = [...found].sort((x, y) => x.measuredTR! - y.measuredTR!);
  const same = (x: RunConditions) =>
    x.temperature === run.temperature && JSON.stringify(x.program) === JSON.stringify(run.program);
  return {
    rows,
    extra: check.peaks.flatMap((_, i) => (used.has(i) ? [] : [i])),
    medianError: median(sizes),
    largestError: sizes.length ? Math.max(...sizes) : null,
    widthRatio: median(
      found.flatMap((r) => (r.measuredWidth === null ? [] : [r.measuredWidth / r.width])),
    ),
    predicted: critical(found.map((r) => ({ compound: r.compound, tR: r.tR, width: r.width }))),
    measured: found.every((r) => r.measuredWidth !== null)
      ? critical(
          measuredOrder.map((r) => ({
            compound: r.compound,
            tR: r.measuredTR!,
            width: r.measuredWidth!,
          })),
        )
      : null,
    sameOrder: measuredOrder.every((r, i) => r === found[i]),
    shifted:
      errors.length >= 3 && (median(sizes) ?? 0) > 1 && new Set(errors.map(Math.sign)).size === 1,
    repeatsScouting: a.runs.some(same),
    otherTemperature: !a.thermal && Math.abs(run.temperature - a.modelTemperature) > 0.5,
  };
}

/** Lowest resolution between neighbours, for peaks in order of elution. */
function critical(
  peaks: readonly { compound: number; tR: number; width: number }[],
): CriticalPair | null {
  let out: CriticalPair | null = null;
  for (let i = 1; i < peaks.length; i++) {
    const [x, y] = [peaks[i - 1]!, peaks[i]!];
    const rs = resolution(x, y);
    if (!out || rs < out.rs) out = { rs, pair: [x.compound, y.compound] };
  }
  return out;
}

function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const v = [...values].sort((x, y) => x - y);
  const mid = v.length >> 1;
  return v.length % 2 ? v[mid]! : (v[mid - 1]! + v[mid]!) / 2;
}

export const samePair = (x: CriticalPair, y: CriticalPair): boolean =>
  y.pair.includes(x.pair[0]) && y.pair.includes(x.pair[1]);

const n = (v: number, digits: number): string =>
  Number.isFinite(v) ? String(Number(v.toFixed(digits))) : 'not eluted';
const signed = (v: number): string => `${v > 0 ? '+' : ''}${v.toFixed(1)}%`;

/** A report of the comparison without compound names, run labels or the project name. */
export function summaryText(a: Analysis, p: Project, check: Check, c: Comparison): string {
  const gradient = (r: Pick<Check, 'program' | 'temperature'>) =>
    `${r.program.map((q) => `${n(q.b, 1)}% B at ${n(q.t, 2)} min`).join(', ')}; ${n(r.temperature, 1)} °C`;
  const label = (compound: number) =>
    `peak ${c.rows.findIndex((r) => r.compound === compound) + 1}`;
  const pair = (x: CriticalPair) => `${x.rs.toFixed(2)} (${x.pair.map(label).join(' and ')})`;
  const found = c.rows.filter((r) => r.peak !== null);
  const by = (m: MatchedBy) => found.filter((r) => r.matchedBy === m).length;
  const lines = [
    'Gradient Scout: prediction compared with a real run',
    '',
    `Peaks compared: ${found.length} of ${c.rows.length} (matched by name ${by('name')}, by predicted time ${by('time')}, by hand ${by('hand')})`,
    `Measured peaks not in the model: ${c.extra.length}`,
  ];
  if (c.medianError !== null)
    lines.push(
      `Retention time error: median ${c.medianError.toFixed(2)}%, largest ${c.largestError!.toFixed(2)}%`,
    );
  if (c.widthRatio !== null)
    lines.push(`Measured width / predicted width, median: ${c.widthRatio.toFixed(2)}`);
  if (c.predicted) lines.push(`Critical resolution, predicted: ${pair(c.predicted)}`);
  if (c.predicted)
    lines.push(
      `Critical resolution, measured: ${c.measured ? pair(c.measured) : 'not available, widths missing'}`,
    );
  lines.push(
    `Elution order: ${c.sameOrder ? 'as predicted' : 'different from predicted'}`,
    '',
    'Conditions',
    `Column: ${n(p.column.length, 1)} x ${n(p.column.diameter, 2)} mm, ${n(p.column.particle, 2)} µm; flow ${n(p.flow, 3)} mL/min`,
    `Dwell volume: ${n(p.dwellVolume, 3)} mL; dead time ${n(a.t0, 3)} min (${a.t0Source})`,
    `Plate number: ${Math.round(a.plates)} (from ${a.platesSource})`,
    ...p.runs.map((r, i) => `Scouting run ${i + 1}: ${gradient(r)}`),
    `This run: ${gradient(check)}`,
  );
  if (c.repeatsScouting) lines.push('Note: this gradient was also a scouting run');
  if (c.otherTemperature) lines.push('Note: this run was at another temperature than the models');
  lines.push(
    '',
    'Peaks in predicted order: retention time and width at base, min',
    ...c.rows.map((r, i) => {
      const measured =
        r.measuredTR === null
          ? 'not found'
          : `${r.measuredTR.toFixed(3)} (${signed(r.errorPercent!)})`;
      const width = `width ${n(r.width, 3)} / ${r.measuredWidth === null ? '-' : n(r.measuredWidth, 3)}`;
      return `Peak ${i + 1}: predicted ${n(r.tR, 3)}, measured ${measured}; ${width}${r.extrapolated ? '; outside scouted range' : ''}`;
    }),
  );
  return lines.join('\n');
}
