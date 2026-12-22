import { expect, test } from 'vitest';
import { fitCompound } from '../../src/engine/fit';
import { eluteModel } from '../../src/engine/retention';
import { linear } from '../helpers';

/**
 * Worked example in the LSS spreadsheet published with Guillarme, Bouvarel, Rouvière & Heinisch,
 * J. Sep. Sci. 45 (2022) 3276, doi:10.1002/jssc.202200161, Supporting Information 2 (CC BY).
 * Four compounds, three gradients (5-95 %B in 5, 10 and 15 min), prediction for 5-80 %B in 2 min.
 */
const t0 = 0.2147435658361303;
const tD = 0.2;
const EXAMPLE = [
  { tR: [3.148, 5.227, 7.111], S: 5.269, logKw: 3.183, predicted: 1.8871 },
  { tR: [1.183, 1.726, 2.184], S: 14.849, logKw: 2.675, predicted: 0.8403 },
  { tR: [1.587, 2.566, 3.462], S: 16.976, logKw: 4.254, predicted: 1.0278 },
  { tR: [2.106, 3.662, 5.163], S: 24.461, logKw: 8.333, predicted: 1.2615 },
];

test('reproduces the published LSS worked example', () => {
  for (const c of EXAMPLE) {
    const f = fitCompound(
      [5, 10, 15].map((tG, i) => ({
        run: { program: linear(tG), t0, tD, temperature: 30 },
        tR: c.tR[i]!,
      })),
    );
    const tR = eluteModel(f.model, { program: linear(2, 0.05, 0.8), t0, tD, temperature: 30 }).tR;
    console.info(
      `S ${f.model.S.toFixed(3)} (published ${c.S}), log kw ${f.model.logKw.toFixed(3)} (${c.logKw}), tR ${tR.toFixed(4)} (${c.predicted}), rms ${f.rmsPercent.toFixed(2)}%`,
    );
    expect(Math.abs(tR / c.predicted - 1)).toBeLessThan(0.02);
  }
});
