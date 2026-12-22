import { describe, expect, test } from 'vitest';
import two from '../../samples/example-two-runs.json';
import four from '../../samples/example-temperature.json';
import { analyse } from '../../src/app/analyse';
import {
  defaultConditions,
  evaluate,
  rangesFor,
  resolutionMap,
  suggest,
  suggestStep,
} from '../../src/app/explore';
import { newProject, parseProject, problems, serialise } from '../../src/app/project';
import { rng } from '../helpers';

const example = parseProject(JSON.stringify(two));
const thermal = parseProject(JSON.stringify(four));

describe('project file', () => {
  test('survives a round trip, including an emptied number field', () => {
    expect(parseProject(serialise(example))).toEqual(example);
    expect(parseProject(serialise({ ...example, flow: NaN })).flow).toBeNaN();
  });
  test('unusable files give a readable error', () => {
    for (const bad of [
      'nope',
      '[]',
      '{}',
      '{"format":"hplc-scout","version":2}',
      '{"format":"hplc-scout","version":1}',
    ]) {
      expect(() => parseProject(bad)).toThrow(/project|version|damaged/);
    }
  });
  test('peak references outside the table are dropped', () => {
    const broken = { ...example, compounds: [{ name: 'x', peaks: [99, -1] }] };
    expect(parseProject(JSON.stringify(broken)).compounds[0]!.peaks).toEqual([null, null]);
  });
  test('problems are reported in words', () => {
    expect(problems(example)).toEqual([]);
    expect(problems({ ...newProject(), flow: 0 })).toEqual([
      'Flow rate must be a number above zero.',
    ]);
  });
});

describe('analysis of the examples', () => {
  test('recovers the values the two-run example was simulated with', () => {
    const a = analyse(example);
    expect(a.fitted).toHaveLength(8);
    expect(a.thermal).toBe(false);
    expect(a.platesSource).toBe('measured widths');
    expect(Math.abs(a.plates / 11000 - 1)).toBeLessThan(0.05);
    const main = a.fitted.find((c) => c.name === 'Main compound')!;
    expect(main.fit.model.S).toBeCloseTo(4.45, 0);
    expect(main.areaShare).toBeGreaterThan(0.85);
  });

  test('uses temperature only with two gradients at two temperatures', () => {
    expect(analyse(thermal).thermal).toBe(true);
    expect(analyse(thermal).fitted).toHaveLength(8);
    const three = {
      ...thermal,
      runs: thermal.runs.slice(0, 3),
      compounds: thermal.compounds.map((c) => ({ ...c, peaks: c.peaks.slice(0, 3) })),
    };
    const a = analyse(three);
    expect(a.thermal).toBe(false);
    expect(a.notes.join()).toMatch(/different temperatures/);
    expect(a.fitted).toHaveLength(8);
  });

  test('explains compounds that cannot be fitted', () => {
    const p = { ...example, compounds: [{ name: 'once', peaks: [0, null] }, ...example.compounds] };
    expect(analyse(p).compounds[0]!.problem).toMatch(/Matched in 1 of the 2/);
    const same = {
      ...example,
      runs: [example.runs[0]!, { ...example.runs[1]!, program: example.runs[0]!.program }],
    };
    expect(analyse(same).compounds[0]!.problem).toMatch(/different gradients/);
    expect(analyse({ ...example, t0: 50 }).compounds[0]!.problem).toMatch(/dead time/);
  });
});

describe('exploring', () => {
  test('map cells equal the full evaluation', () => {
    for (const [p, axis] of [
      [example, 'end'],
      [example, 'start'],
      [thermal, 'temperature'],
    ] as const) {
      const a = analyse(p);
      const at = defaultConditions(a);
      const map = resolutionMap(a, at, axis, 5, 4);
      map.ys.forEach((y, j) =>
        map.xs.forEach((tG, i) => {
          const e = evaluate(a, { ...at, tG, [axis]: y });
          expect(map.rs[j * map.xs.length + i]).toBeCloseTo(e.criticalRs, 9);
          expect(map.extrapolated[j * map.xs.length + i]).toBe(e.extrapolated.length > 0);
        }),
      );
    }
  });

  test('the fastest suggestion holds the target under small changes and is no slower than the best', () => {
    for (const p of [example, thermal]) {
      const a = analyse(p);
      const s = suggest(a, 1.5);
      expect(s.map((x) => x.kind)).toEqual(['fastest', 'best']);
      const [fast, best] = s as [(typeof s)[0], (typeof s)[0]];
      expect(fast!.worstRs).toBeGreaterThanOrEqual(1.5);
      expect(fast!.result.criticalRs).toBeGreaterThanOrEqual(fast!.worstRs);
      expect(best!.worstRs).toBeGreaterThanOrEqual(fast!.worstRs);
      expect(fast!.result.extrapolated).toEqual([]);
      console.info(
        p.title,
        s.map((x) => ({
          k: x.kind,
          ...x.result.conditions,
          rs: x.result.criticalRs,
          w: x.worstRs,
          end: x.result.runTime,
        })),
      );
    }
  });

  test('a step is offered only when it clearly beats the linear gradient', () => {
    const seen: string[] = [];
    for (const p of [example, thermal]) {
      const a = analyse(p);
      for (const target of [1, 1.5, 2, 2.5, 3, 50]) {
        const linear = suggest(a, target);
        const step = suggestStep(a, target, linear);
        seen.push(step ? 'yes' : 'no');
        if (!step) continue;
        expect(step.result.conditions.step).toBeDefined();
        expect(step.result.extrapolated).toEqual([]);
        if (linear[0]!.meetsTarget) {
          expect(step.worstRs).toBeGreaterThanOrEqual(target);
          expect(step.result.runTime).toBeLessThanOrEqual(0.9 * linear[0]!.result.runTime);
        } else expect(step.worstRs).toBeGreaterThanOrEqual(linear[0]!.worstRs + 0.2);
      }
    }
    console.info('steps offered', seen.join(' '));
    expect(new Set(seen)).toEqual(new Set(['yes', 'no']));
  });

  test('an unreachable target gives only the best option, marked as short of it', () => {
    const s = suggest(analyse(example), 50);
    expect(s).toHaveLength(1);
    expect(s[0]).toMatchObject({ kind: 'best', meetsTarget: false });
  });

  test('runs at constant %B give no suggestion instead of failing', () => {
    const flat = (b: number) => [
      { t: 0, b },
      { t: 30, b },
    ];
    const p = {
      ...example,
      runs: example.runs.map((r, i) => ({
        ...r,
        program: flat(40 + 10 * i),
        peaks: [6 - 2 * i, 9 - 3 * i].map((tR, n) => ({ name: `P${n}`, tR })),
      })),
      compounds: [0, 1].map((n) => ({ name: `P${n}`, peaks: [n, n] })),
    };
    const a = analyse(p);
    expect(a.fitted).toHaveLength(2);
    expect(evaluate(a, defaultConditions(a)).criticalRs).toBeGreaterThan(0);
    for (const s of suggest(a, 1.5)) expect(s.result.criticalRs).toBeGreaterThan(0);
  });

  test('random runs never crash or give NaN', () => {
    const r = rng(99);
    const pick = (lo: number, hi: number) => lo + (hi - lo) * r.uniform();
    for (let n = 0; n < 150; n++) {
      const count = 2 + Math.floor(pick(0, 4));
      const size = 2 + Math.floor(pick(0, 6));
      const runs = Array.from({ length: count }, (_, i) => {
        let t = 0;
        const program = [
          { t: 0, b: pick(0, 100) },
          ...Array.from({ length: 1 + Math.floor(pick(0, 3)) }, () => ({
            t: (t += pick(0, 40)),
            b: pick(0, 100),
          })),
        ];
        const peaks = Array.from({ length: size }, (_, k) => ({
          name: `C${k}`,
          tR: pick(0.5, 70),
          width: pick(0.01, 1),
          area: pick(1, 100),
        }));
        return { name: `R${i}`, temperature: r.uniform() < 0.5 ? 30 : 50, program, peaks };
      });
      const p = {
        ...example,
        t0: pick(0.2, 3),
        dwellVolume: pick(0, 3),
        runs,
        compounds: Array.from({ length: size }, (_, k) => ({
          name: `C${k}`,
          peaks: runs.map(() => k),
        })),
      };
      const a = analyse(p);
      expect(a.plates).toBeGreaterThan(0);
      if (a.fitted.length < 2) continue;
      const at = defaultConditions(a);
      const linear = suggest(a, 1.5);
      suggestStep(a, 1.5, linear);
      const values = [
        ...resolutionMap(a, at, 'end', 8, 6).rs,
        evaluate(a, at).criticalRs,
        ...linear.map((s) => s.worstRs),
      ];
      expect(values.some(Number.isNaN), `case ${n}`).toBe(false);
    }
  }, 30_000);

  test('40 compounds: map and suggestions stay quick', () => {
    const r = rng(3);
    const peaks = Array.from({ length: 40 }, (_, i) => ({
      name: `P${i}`,
      a: 1.5 + 0.06 * i + 0.1 * r.uniform(),
    }));
    const t = (a: number, tG: number) => 2 + a * (tG === 15 ? 3 : 7);
    const p = {
      ...thermal,
      runs: thermal.runs.map((run) => ({
        ...run,
        peaks: peaks.map((q) => ({ name: q.name, tR: t(q.a, run.program[1]!.t) })),
      })),
      compounds: peaks.map((q, i) => ({ name: q.name, peaks: [i, i, i, i] })),
    };
    const t1 = performance.now();
    const a = analyse(p);
    const t2 = performance.now();
    resolutionMap(a, defaultConditions(a), 'end');
    const t3 = performance.now();
    suggest(a, 1.5);
    const t4 = performance.now();
    suggestStep(a, 1.5, suggest(a, 1.5));
    console.info(`step search ${(performance.now() - t4).toFixed(0)} ms`);
    console.info(
      `fit ${(t2 - t1).toFixed(0)} ms, map ${(t3 - t2).toFixed(0)} ms, suggest ${(t4 - t3).toFixed(0)} ms, fitted ${a.fitted.length}`,
      rangesFor(a),
    );
    expect(t3 - t2).toBeLessThan(1000);
  });
});
