import { eluteModel } from './retention';
import type { RetentionModel, RunConditions } from './types';

/**
 * Baseline width (4 sigma) of a gradient peak: W = 4 N^-1/2 t0 (1 + kE).
 * The band-compression factor G is taken as 1, which gives wider peaks and so a cautious
 * resolution. See docs/METHODS.md.
 */
export const peakWidth = (N: number, t0: number, kE: number): number =>
  (4 * t0 * (1 + kE)) / Math.sqrt(N);

/** Plate number that reproduces one measured baseline width. */
export const platesFromWidth = (width: number, t0: number, kE: number): number =>
  ((4 * t0 * (1 + kE)) / width) ** 2;

export interface PredictedPeak {
  /** Index into the list of models. */
  index: number;
  tR: number;
  /** Baseline width, 4 sigma. */
  width: number;
}

export interface Prediction {
  /** In elution order. */
  peaks: PredictedPeak[];
  /** Lowest resolution between neighbouring peaks. Infinity with fewer than two peaks. */
  criticalRs: number;
  /** Position in `peaks` of the first peak of the critical pair, or -1. */
  criticalAt: number;
}

export function resolution(
  a: Omit<PredictedPeak, 'index'>,
  b: Omit<PredictedPeak, 'index'>,
): number {
  const rs = (2 * Math.abs(b.tR - a.tR)) / (a.width + b.width);
  // A compound that never leaves the column has an infinite time and width: count it as unresolved.
  return Number.isNaN(rs) ? 0 : rs;
}

export function predict(
  models: readonly RetentionModel[],
  run: RunConditions,
  N: number,
): Prediction {
  const peaks = models.map((m, index): PredictedPeak => {
    const e = eluteModel(m, run);
    return { index, tR: e.tR, width: peakWidth(N, run.t0, e.kE) };
  });
  peaks.sort((a, b) => (a.tR === b.tR ? 0 : a.tR - b.tR));
  let criticalRs = Infinity;
  let criticalAt = -1;
  for (let i = 1; i < peaks.length; i++) {
    const rs = resolution(peaks[i - 1] as PredictedPeak, peaks[i] as PredictedPeak);
    if (rs < criticalRs) {
      criticalRs = rs;
      criticalAt = i - 1;
    }
  }
  return { peaks, criticalRs, criticalAt };
}
