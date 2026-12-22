import { expect, test } from 'vitest';
import { deadVolume, estimatePlates } from '../../src/engine/column';
import { peakWidth, platesFromWidth, predict } from '../../src/engine/resolution';

const iso = (phi: number) => ({ program: [{ t: 0, phi }], t0: 1, tD: 0, temperature: 30 });
const model = (logKw: number) => ({ logKw, S: 0.001, dLogKw: 0, dS: 0, tRef: 30 });

test('width and plate number are inverses', () => {
  expect(peakWidth(10000, 1.5, 3)).toBeCloseTo(0.24, 12);
  expect(platesFromWidth(0.24, 1.5, 3)).toBeCloseTo(10000, 6);
});

test('critical resolution matches a hand calculation', () => {
  // tR = 2, 3 and 3.2 min; N = 10000, so W = 0.08, 0.12 and 0.128 min.
  const p = predict([model(Math.log10(2.2)), model(0), model(Math.log10(2))], iso(0), 10000);
  expect(p.peaks.map((x) => x.index)).toEqual([1, 2, 0]);
  expect(p.peaks.map((x) => x.tR)).toEqual([2, 3, 3.2].map((v) => expect.closeTo(v, 9)));
  expect(p.criticalAt).toBe(1);
  expect(p.criticalRs).toBeCloseTo((2 * 0.2) / (0.12 + 0.128), 9);
});

test('a single peak has no critical pair', () => {
  expect(predict([model(0)], iso(0), 10000)).toMatchObject({
    criticalRs: Infinity,
    criticalAt: -1,
  });
});

test('column estimates: 150 x 4.6 mm, 5 µm', () => {
  const c = { length: 150, diameter: 4.6, particle: 5 };
  expect(deadVolume(c)).toBeCloseTo(1.587, 3);
  expect(estimatePlates(c)).toBeCloseTo(10000, 6);
});
