import { deadVolume, estimatePlates } from '../engine/column';
import { fitCompound, type FitResult } from '../engine/fit';
import { platesFromWidth } from '../engine/resolution';
import { eluteModel } from '../engine/retention';
import type { RunConditions } from '../engine/types';
import type { Project } from './project';

export interface Compound {
  name: string;
  /** Mean share of total peak area over the runs, or null without areas. */
  areaShare: number | null;
  fit: FitResult | null;
  /** Why there is no fit. */
  problem: string | null;
}

export interface FittedCompound extends Compound {
  fit: FitResult;
}

export interface Analysis {
  t0: number;
  t0Source: 'entered' | 'estimated';
  tD: number;
  runs: RunConditions[];
  compounds: Compound[];
  fitted: FittedCompound[];
  /** Whether temperature is part of the model. */
  thermal: boolean;
  /** The one temperature the models describe when temperature is not part of them, °C. */
  modelTemperature: number;
  plates: number;
  platesSource: 'measured widths' | 'column estimate';
  /** How many measured widths the plate number rests on. */
  widthCount: number;
  notes: string[];
}

export const FWHM_TO_BASELINE = 4 / (2 * Math.sqrt(2 * Math.log(2)));

export function analyse(p: Project): Analysis {
  const t0 = p.t0 ?? deadVolume(p.column) / p.flow;
  const tD = p.dwellVolume / p.flow;
  const runs = p.runs.map((r): RunConditions => ({
    program: r.program.map((q) => ({ t: q.t, phi: q.b / 100 })),
    t0,
    tD,
    temperature: r.temperature,
  }));
  const notes: string[] = [];

  const byTemperature = new Map<number, number>();
  for (const r of runs)
    byTemperature.set(r.temperature, (byTemperature.get(r.temperature) ?? 0) + 1);
  const severalT = byTemperature.size > 1;
  const thermal = severalT && [...byTemperature.values()].filter((n) => n >= 2).length >= 2;
  if (severalT && !thermal) {
    notes.push(
      'Your runs are at different temperatures. To model temperature, run two gradient times at each of two temperatures (four runs). Until then, only runs at the most common temperature are used.',
    );
  }
  const mainT = [...byTemperature.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];

  const totals = p.runs.map((r) => r.peaks.reduce((s, k) => s + (k.area ?? 0), 0));
  const compounds = p.compounds.map((c): Compound => {
    const shares: number[] = [];
    const observations = c.peaks.flatMap((i, r) => {
      const peak = i === null ? undefined : p.runs[r]?.peaks[i];
      const run = runs[r];
      if (!peak || !run) return [];
      if (peak.area && totals[r]) shares.push(peak.area / totals[r]);
      return !thermal && severalT && run.temperature !== mainT ? [] : [{ run, tR: peak.tR }];
    });
    const areaShare = shares.length ? shares.reduce((a, b) => a + b, 0) / shares.length : null;
    const base = { name: c.name, areaShare };
    if (observations.some((o) => o.tR <= t0)) {
      return {
        ...base,
        fit: null,
        problem:
          'Elutes at or before the dead time. Check the dead time, flow rate and column size.',
      };
    }
    const needed = thermal ? 4 : 2;
    if (observations.length < needed) {
      return {
        ...base,
        fit: null,
        problem: `Matched in ${observations.length} of the ${needed} runs a fit needs.`,
      };
    }
    if (
      new Set(observations.map((o) => JSON.stringify([o.run.program, o.run.temperature]))).size <
      needed
    ) {
      return {
        ...base,
        fit: null,
        problem:
          'The runs need different gradients. Repeat injections of one gradient cannot be fitted.',
      };
    }
    try {
      return {
        ...base,
        fit: fitCompound(observations, { useTemperature: thermal }),
        problem: null,
      };
    } catch {
      return {
        ...base,
        fit: null,
        problem: 'No retention model fits these times. Check the peak matching.',
      };
    }
  });
  const fitted = compounds.filter((c): c is FittedCompound => c.fit !== null);

  const plates: number[] = [];
  const toBaseline = p.widthKind === 'half-height' ? FWHM_TO_BASELINE : 1;
  p.compounds.forEach((c, n) => {
    const fit = compounds[n]?.fit;
    if (!fit) return;
    c.peaks.forEach((i, r) => {
      const width = i === null ? undefined : p.runs[r]?.peaks[i]?.width;
      const run = runs[r];
      if (width && run)
        plates.push(platesFromWidth(width * toBaseline, t0, eluteModel(fit.model, run).kE));
    });
  });
  plates.sort((a, b) => a - b);
  const measured = plates[Math.floor(plates.length / 2)];
  const estimate = estimatePlates(p.column);
  if (measured && measured > 2.5 * estimate) {
    notes.push(
      'The measured widths suggest an unusually efficient column. Check whether they are baseline or half-height widths, and their units.',
    );
  }
  return {
    t0,
    t0Source: p.t0 === null ? 'estimated' : 'entered',
    tD,
    runs,
    compounds,
    fitted,
    thermal,
    modelTemperature: mainT ?? NaN,
    plates: measured ?? estimate,
    platesSource: measured ? 'measured widths' : 'column estimate',
    widthCount: plates.length,
    notes,
  };
}
