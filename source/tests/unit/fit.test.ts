import { describe, expect, test } from 'vitest';
import { fitCompound } from '../../src/engine/fit';
import { elute, eluteModel } from '../../src/engine/retention';
import type { RetentionModel, RunConditions } from '../../src/engine/types';
import { linear, quantile, rng } from '../helpers';

const run = (tG: number, temperature = 30): RunConditions => ({
  program: linear(tG),
  t0: 1.2,
  tD: 0.8,
  temperature,
});

// Ten solutes spread over the small-molecule range, including a close pair.
const TRUTH: [number, number][] = [
  [1.6, 3.2],
  [1.9, 3.0],
  [2.2, 4.1],
  [2.45, 3.9],
  [2.5, 4.3],
  [2.9, 4.4],
  [3.2, 5.2],
  [3.6, 4.8],
  [4.1, 5.6],
  [4.8, 6.1],
];

describe('fitting', () => {
  test('two exact runs give back log kw and S', () => {
    for (const [logKw, S] of TRUTH) {
      const obs = [10, 30].map((tG) => ({ run: run(tG), tR: elute(logKw, S, run(tG)).tR }));
      const f = fitCompound(obs);
      expect(f.model.logKw).toBeCloseTo(logKw, 4);
      expect(f.model.S).toBeCloseTo(S, 4);
      expect(f.rmsPercent).toBeLessThan(1e-6);
    }
  });

  test('synthetic round trip with 0.5% noise predicts new gradients within 1-2%', () => {
    const r = rng(20261221);
    for (const [design, targets] of [
      [
        [10, 30],
        [15, 20, 25],
      ],
      [
        [10, 20, 30],
        [15, 25],
      ],
    ] as const) {
      const errors: number[] = [];
      for (let trial = 0; trial < 100; trial++) {
        for (const [logKw, S] of TRUTH) {
          const obs = design.map((tG) => ({
            run: run(tG),
            tR: elute(logKw, S, run(tG)).tR * (1 + 0.005 * r.normal()),
          }));
          const f = fitCompound(obs);
          for (const tG of targets) {
            errors.push(
              100 * Math.abs(eluteModel(f.model, run(tG)).tR / elute(logKw, S, run(tG)).tR - 1),
            );
          }
        }
      }
      console.info(
        `round trip ${design.join('+')} min: median ${quantile(errors, 0.5).toFixed(2)}%, 95th percentile ${quantile(errors, 0.95).toFixed(2)}%, max ${Math.max(...errors).toFixed(2)}%`,
      );
      expect(quantile(errors, 0.95)).toBeLessThan(1);
      expect(Math.max(...errors)).toBeLessThan(2);
    }
  });

  test('four runs at two temperatures give back the temperature model', () => {
    const truth: RetentionModel = { logKw: 3.1, S: 4.6, dLogKw: -0.012, dS: -0.008, tRef: 40 };
    const conditions = [run(10, 30), run(30, 30), run(10, 50), run(30, 50)];
    const f = fitCompound(
      conditions.map((c) => ({ run: c, tR: eluteModel(truth, c).tR })),
      { useTemperature: true },
    );
    for (const c of [run(20, 40), run(15, 35)]) {
      expect(eluteModel(f.model, c).tR).toBeCloseTo(eluteModel(truth, c).tR, 4);
    }
    expect(f.model.dLogKw).toBeCloseTo(-0.012, 4);
    expect(f.model.dS).toBeCloseTo(-0.008, 3);
  });

  test('an inconsistent third run is flagged as a poor fit', () => {
    const tr = (tG: number) => elute(3, 4.5, run(tG)).tR;
    const f = fitCompound([
      { run: run(10), tR: tr(10) },
      { run: run(20), tR: tr(20) * 1.1 },
      { run: run(30), tR: tr(30) },
    ]);
    expect(f.warnings).toContain('poor-fit');
  });

  test('unretained and early solutes are flagged', () => {
    const f = fitCompound([
      { run: run(10), tR: 1.22 },
      { run: run(30), tR: 1.23 },
    ]);
    expect(f.warnings).toContain('not-retained');
    const early = [10, 30].map((tG) => ({ run: run(tG), tR: elute(0.6, 3, run(tG)).tR }));
    expect(fitCompound(early).warnings).toContain('weakly-retained');
  });
});
