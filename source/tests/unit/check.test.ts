import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import two from '../../samples/example-two-runs.json';
import four from '../../samples/example-temperature.json';
import { analyse } from '../../src/app/analyse';
import { compare, summaryText } from '../../src/app/check';
import { predictRun } from '../../src/app/explore';
import {
  carryPicks,
  NOT_FOUND,
  parseProject,
  serialise,
  type Check,
  type Project,
} from '../../src/app/project';
import { detectMapping, readPeaks, readTable } from '../../src/io/peakTable';

const example = parseProject(JSON.stringify(two));
const a = analyse(example);
const table = readTable(readFileSync('samples/run-check.csv', 'utf8'));
const peaks = readPeaks(table, detectMapping(table)).peaks;
const program = [
  { t: 0, b: 5 },
  { t: 25, b: 95 },
];
const check: Check = { temperature: 35, program, peaks, picks: [] };
const names = (p: Project, c: Check) =>
  compare(analyse(p), p, c).rows.map((r) => (r.peak === null ? null : c.peaks[r.peak]!.name));
const unnamed = check.peaks.map((p, i) => ({ ...p, name: `Peak ${i + 1}` }));

describe('comparing a run with its prediction', () => {
  test('simulated third run: small errors, right pairs, resolution close', () => {
    const c = compare(a, example, check);
    expect(c.rows.map((r) => r.matchedBy)).toEqual(Array(8).fill('name'));
    // The simulation has 0.2% random error in time and 3% in width.
    expect(c.medianError!).toBeLessThan(0.4);
    expect(c.largestError!).toBeLessThan(1);
    expect(Math.abs(c.widthRatio! - 1)).toBeLessThan(0.05);
    expect(c.predicted!.rs / c.measured!.rs).toBeGreaterThan(0.75);
    expect(c.predicted!.rs / c.measured!.rs).toBeLessThan(1.33);
    expect([c.extra, c.sameOrder, c.shifted, c.repeatsScouting, c.otherTemperature]).toEqual([
      [],
      true,
      false,
      false,
      false,
    ]);
  });

  test('hand-calculated errors, widths and resolution', () => {
    // Measured peaks placed at known offsets from the prediction.
    const run = {
      program: program.map((q) => ({ t: q.t, phi: q.b / 100 })),
      t0: a.t0,
      tD: a.tD,
      temperature: 35,
    };
    const exact = predictRun(a, run).peaks.map((k) => ({
      name: a.fitted[k.index]!.name,
      tR: k.tR / 0.98, // predicted is 2% below measured
      width: 2 * k.width,
    }));
    const p: Project = { ...example, widthKind: 'baseline' };
    const c = compare(a, p, { ...check, peaks: exact });
    expect(c.medianError).toBeCloseTo(2, 8);
    expect(c.largestError).toBeCloseTo(2, 8);
    expect(c.rows[0]!.errorPercent).toBeCloseTo(2, 8);
    expect(c.shifted).toBe(true);
    expect(c.widthRatio).toBeCloseTo(2, 8);
    expect(c.measured!.rs).toBeCloseTo(c.predicted!.rs / 0.98 / 2, 8);
    expect(c.measured!.pair).toEqual(c.predicted!.pair);
    // Half-height widths are 2.355 sigma; the base is 4.
    const half = compare(a, example, { ...check, peaks: exact });
    expect(half.widthRatio! / c.widthRatio!).toBeCloseTo(4 / 2.35482, 4);
  });

  test('peaks without names are matched by time and area, and said to be', () => {
    const c = compare(a, example, { ...check, peaks: unnamed });
    expect(c.rows.map((r) => r.matchedBy)).toEqual(Array(8).fill('time'));
    expect(c.rows.map((r) => r.peak)).toEqual(compare(a, example, check).rows.map((r) => r.peak));
  });

  test('missing, extra and far-off peaks', () => {
    const c = compare(a, example, {
      ...check,
      peaks: [{ name: 'Solvent', tR: 1.6 }, ...peaks.slice(1)],
    });
    expect(c.rows.filter((r) => r.peak === null).map((r) => r.name)).toEqual([peaks[0]!.name]);
    expect(c.extra).toEqual([0]);
    const far = compare(a, example, { ...check, peaks: [{ name: 'Peak 1', tR: 60 }] });
    expect([far.medianError, far.predicted, far.measured]).toEqual([null, null, null]);
    expect(far.extra).toEqual([0]);
  });

  test('no widths: times are compared, measured resolution is not claimed', () => {
    const c = compare(a, example, {
      ...check,
      peaks: peaks.map(({ width: _, ...p }, i) => (i === 3 ? p : { ...p, width: 0.1 })),
    });
    expect(c.measured).toBeNull();
    expect(c.predicted).not.toBeNull();
    expect(c.medianError).not.toBeNull();
  });

  test('choices made by hand win, and the displaced compound is matched again', () => {
    const c = compare(a, example, { ...check, peaks: unnamed });
    const [x, y] = [c.rows[0]!, c.rows[1]!];
    const picks = a.compounds.map((_, i) => (i === x.compound ? y.peak : null));
    const d = compare(a, example, { ...check, peaks: unnamed, picks });
    expect(d.rows[0]).toMatchObject({ peak: y.peak, matchedBy: 'hand' });
    expect(d.rows[1]!.peak).toBe(x.peak);
    expect(d.sameOrder).toBe(false);
    picks[x.compound] = NOT_FOUND;
    const e = compare(a, example, { ...check, picks });
    expect(e.rows[0]).toMatchObject({ peak: null, matchedBy: 'hand' });
    expect(e.extra).toEqual([x.peak]);
  });

  test('the check run never changes the fit', () => {
    expect(analyse({ ...example, check })).toEqual(a);
  });

  test('notes a repeated scouting run and another temperature', () => {
    const scouting = compare(a, example, { ...check, program: example.runs[0]!.program });
    expect(scouting.repeatsScouting).toBe(true);
    expect(compare(a, example, { ...check, temperature: 45 }).otherTemperature).toBe(true);
    const thermal = parseProject(JSON.stringify(four));
    expect(compare(analyse(thermal), thermal, { ...check, temperature: 40 }).otherTemperature).toBe(
      false,
    );
  });

  test('compounds that never elute and a multi-step gradient give no undefined numbers', () => {
    for (const bs of [
      [0, 0, 2],
      [5, 30, 95],
    ]) {
      const c = { ...check, program: bs.map((b, i) => ({ t: 10 * i, b })) };
      const r = compare(a, example, c);
      expect(summaryText(a, example, c, r)).not.toMatch(/NaN|Infinity|undefined/);
      expect(names(example, c).length).toBe(8);
    }
  });
});

test('the summary has the numbers but no names', () => {
  const secret: Project = {
    ...example,
    title: 'SECRET project',
    runs: example.runs.map((r) => ({ ...r, name: 'SECRET run' })),
    compounds: example.compounds.map((c, i) => ({ ...c, name: `SECRET-${i}` })),
  };
  const b = analyse(secret);
  const c: Check = { ...check, peaks: peaks.map((p, i) => ({ ...p, name: `SECRET ${i} x` })) };
  const picks = compare(a, example, check).rows.reduce<(number | null)[]>((s, r) => {
    s[r.compound] = r.peak;
    return s;
  }, []);
  const text = summaryText(b, secret, { ...c, picks }, compare(b, secret, { ...c, picks }));
  expect(text).not.toMatch(/SECRET|Impurity|Main/);
  expect(text).toContain(
    'Peaks compared: 8 of 8 (matched by name 0, by predicted time 0, by hand 8)',
  );
  expect(text).toMatch(/Critical resolution, measured: \d/);
  expect(text).toContain('This run: 5% B at 0 min, 95% B at 25 min; 35 °C');
  expect(text.match(/^Peak \d+: predicted/gm)).toHaveLength(8);
});

describe('saving a check run', () => {
  const picks = [3, NOT_FOUND, ...Array<null>(6).fill(null)];
  test('survives a round trip', () => {
    const p = { ...example, check: { ...check, picks } };
    expect(parseProject(serialise(p))).toEqual(p);
    const blank = { ...p, check: { ...p.check, temperature: NaN } };
    expect(parseProject(serialise(blank)).check!.temperature).toBeNaN();
  });
  test('projects saved before it existed open unchanged', () => {
    for (const old of [two, four]) {
      const p = parseProject(JSON.stringify(old));
      expect(p).toEqual(old);
      expect('check' in p).toBe(false);
    }
  });
  test('damaged choices are dropped', () => {
    const p = { ...example, check: { ...check, picks: [99, -2, 'x', 1.5] } };
    expect(parseProject(JSON.stringify(p)).check!.picks).toEqual(Array(8).fill(null));
    expect(() => parseProject(JSON.stringify({ ...example, check: 5 }))).toThrow(/damaged/);
  });
  test('choices follow their compounds when one is left out', () => {
    const rows = example.compounds;
    const after = rows.filter((_, i) => i !== 0);
    expect(carryPicks([null, 5, 6], rows, after).slice(0, 3)).toEqual([5, 6, null]);
    const renamed = rows.map((c) => ({ ...c, name: 'x' }));
    expect(carryPicks([null, 5], rows, renamed).slice(0, 2)).toEqual([null, 5]);
  });
});
