import { existsSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { fitCompound, isExtrapolated } from '../../src/engine/fit';
import { eluteModel } from '../../src/engine/retention';
import type { RunConditions } from '../../src/engine/types';
import { quantile } from '../helpers';

/**
 * Prediction accuracy on measured data: MCMRT, Zhang et al., Sci. Data 11, 946 (2024).
 * Skipped unless the data has been downloaded (see scripts/fetch-data.mjs): the license does not
 * let us commit it. The dwell volume is not reported, so it is estimated once per column from the
 * odd-numbered compounds, and accuracy is reported only for the even-numbered ones.
 */
const file = new URL('../../data/mcmrt.json', import.meta.url);
interface Compound {
  id: number;
  name: string;
  tR: Record<string, number>;
}
interface Data {
  methods: Record<
    string,
    { t0: number; temperature: number; steps: { t: number; flow: number; b: number }[] }
  >;
  compounds: Compound[];
}

const COLUMNS = [
  {
    name: 'Acclaim C18, single linear gradients',
    calibrate: ['CM 02', 'CM 08', 'CM 12'],
    cases: [
      { fit: ['CM 02', 'CM 12'], predict: 'CM 08', kind: 'between', limit: 1 },
      { fit: ['CM 02', 'CM 08'], predict: 'CM 12', kind: 'beyond', limit: 2 },
      { fit: ['CM 02', 'CM 12'], predict: 'CM 10', kind: 'new flow rate', limit: 2 },
    ],
  },
  {
    name: 'HSS T3, multi-segment gradients',
    calibrate: ['CM 01', 'CM 06', 'CM 13'],
    cases: [
      { fit: ['CM 01', 'CM 13'], predict: 'CM 06', kind: 'between', limit: 2 },
      { fit: ['CM 01', 'CM 16'], predict: 'CM 13', kind: 'between', limit: 2 },
      { fit: ['CM 06', 'CM 13'], predict: 'CM 16', kind: 'beyond', limit: 2 },
    ],
  },
];

test.skipIf(!existsSync(file))(
  'MCMRT: predictions for measured gradients that were not fitted',
  { timeout: 60_000 },
  () => {
    const data = JSON.parse(readFileSync(file, 'utf8')) as Data;
    const run = (cm: string, dwellVolume: number): RunConditions => {
      const m = data.methods[cm]!;
      const flow = m.steps[0]!.flow;
      const steps = m.steps.slice(0, -2); // the last two steps re-equilibrate the column
      expect(steps.every((s) => s.flow === flow)).toBe(true);
      // Solvent A already contains 10% methanol.
      const program = steps.map((s) => ({ t: s.t, phi: 0.1 + 0.9 * (s.b / 100) }));
      return { program, t0: m.t0, tD: dwellVolume / flow, temperature: m.temperature };
    };
    /** Compounds the tool declines to model, because their times contradict any LSS model. */
    const refused = new Set<string>();
    const fit = (c: Compound, methods: string[], vd: number) => {
      const observations = methods.map((cm) => ({ run: run(cm, vd), tR: c.tR[cm]! }));
      // Retention factor above 1 in every run: the tool flags earlier peaks as unreliable.
      if (observations.some((o) => !(o.tR > 2 * o.run.t0))) return null;
      try {
        return fitCompound(observations);
      } catch {
        refused.add(
          `${c.id} ${c.name} (${methods.join(', ')}: ${observations.map((o) => o.tR).join(', ')} min)`,
        );
        return null;
      }
    };

    for (const column of COLUMNS) {
      const odd = data.compounds.filter((c) => c.id % 2 === 1);
      const even = data.compounds.filter((c) => c.id % 2 === 0);
      let best = { vd: 0, rms: Infinity };
      for (let vd = 0; vd <= 0.5001; vd += 0.05) {
        const rms = quantile(
          odd.flatMap((c) => fit(c, column.calibrate, vd)?.rmsPercent ?? []),
          0.5,
        );
        if (rms < best.rms) best = { vd, rms };
      }
      console.info(
        `${column.name}: dwell volume ${best.vd.toFixed(2)} mL from odd-numbered compounds (median rms ${best.rms.toFixed(2)}%)`,
      );
      for (const k of column.cases) {
        const rows = even.flatMap((c) => {
          const f = fit(c, k.fit, best.vd);
          if (!f || c.tR[k.predict] === undefined) return [];
          const e = eluteModel(f.model, run(k.predict, best.vd));
          const flagged = isExtrapolated(f, e.phiE) || f.warnings.some((w) => w !== 'exact-fit');
          return [{ error: 100 * (e.tR / c.tR[k.predict]! - 1), flagged }];
        });
        const summary = (r: typeof rows) => {
          const a = r.map((x) => Math.abs(x.error));
          if (a.length === 0) return '0 | - | - | -';
          const within2 = ((100 * a.filter((e) => e <= 2).length) / a.length).toFixed(0);
          return `${a.length} | ${quantile(a, 0.5).toFixed(2)} | ${quantile(a, 0.9).toFixed(2)} | ${within2}`;
        };
        const abs = rows.map((r) => Math.abs(r.error));
        console.info(
          `| ${k.fit.join(' + ')} → ${k.predict} (${k.kind}) | ${summary(rows)} | ${summary(rows.filter((r) => !r.flagged))} | ${summary(rows.filter((r) => r.flagged))} |`,
        );
        expect(abs.length).toBeGreaterThan(100);
        expect(quantile(abs, 0.5)).toBeLessThan(k.limit);
      }
    }
    console.info(`No model possible: ${[...refused].join('; ') || 'none'}`);
    expect(refused.size).toBeLessThan(10);
  },
);
