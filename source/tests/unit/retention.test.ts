import { describe, expect, test } from 'vitest';
import cases from '../fixtures/migration-ode.json';
import { closedFormTR, elute, phiAt } from '../../src/engine/retention';

describe('gradient migration', () => {
  test('matches an independent ODE solution for every program shape, dwell and solute', () => {
    expect(cases.length).toBe(90);
    for (const c of cases) {
      const program = c.program.map(([t, phi]) => ({ t: t!, phi: phi! }));
      const { tR } = elute(c.logKw, c.S, { program, t0: c.t0, tD: c.tD, temperature: 30 });
      expect(
        Math.abs(tR - c.tR) / c.tR,
        `${c.name} logKw=${c.logKw} t0=${c.t0} tD=${c.tD}`,
      ).toBeLessThan(1e-5);
    }
  });

  test('equals the Snyder-Dolan closed form when there is no dwell', () => {
    for (const S of [3, 5, 12]) {
      for (const tG of [5, 15, 60]) {
        const p = { S, tG, dPhi: 0.9, t0: 1.1, tD: 0 };
        const logKw = 2.5 + 0.05 * S;
        const program = [
          { t: 0, phi: 0.05 },
          { t: tG, phi: 0.95 },
        ];
        const e = elute(logKw, S, { program, t0: p.t0, tD: 0, temperature: 30 });
        expect(e.where).toBe('in-gradient');
        expect(e.tR).toBeCloseTo(closedFormTR({ ...p, k0: 10 ** 2.5 }), 9);
      }
    }
  });

  test('approaches the closed form with dwell for strongly retained solutes', () => {
    const p = { S: 5, tG: 20, dPhi: 0.9, t0: 1, tD: 1.5, k0: 10 ** 3.5 };
    const program = [
      { t: 0, phi: 0.05 },
      { t: 20, phi: 0.95 },
    ];
    const { tR } = elute(3.5 + 0.25, 5, { program, t0: 1, tD: 1.5, temperature: 30 });
    expect(Math.abs(tR - closedFormTR(p)) / tR).toBeLessThan(1e-3);
  });

  test('is isocratic when the program is flat: tR = t0 (1 + k)', () => {
    const run = { program: [{ t: 0, phi: 0.4 }], t0: 1.5, tD: 1, temperature: 30 };
    expect(elute(3, 5, run).tR).toBeCloseTo(1.5 * (1 + 10), 10);
    expect(elute(3, 5, run).where).toBe('before-gradient');
  });

  test('phiAt follows ramps, holds and steps', () => {
    const p = [
      { t: 0, phi: 0.1 },
      { t: 5, phi: 0.1 },
      { t: 5, phi: 0.3 },
      { t: 15, phi: 0.5 },
    ];
    expect(phiAt(p, 2)).toBeCloseTo(0.1);
    expect(phiAt(p, 10)).toBeCloseTo(0.4);
    expect(phiAt(p, 99)).toBeCloseTo(0.5);
  });
});
