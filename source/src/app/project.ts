import type { CompoundRow } from '../engine/match';
import type { Peak } from '../io/peakTable';

/** Everything the user enters. This is also the saved file format. */
export interface Project {
  format: 'hplc-scout';
  version: 1;
  title: string;
  column: { length: number; diameter: number; particle: number };
  /** mL/min */
  flow: number;
  /** mL */
  dwellVolume: number;
  /** min; null = estimate from the column dimensions. */
  t0: number | null;
  widthKind: 'baseline' | 'half-height';
  runs: Run[];
  compounds: CompoundRow[];
  /** A run made to test a prediction. It never takes part in the fit. */
  check?: Check;
}

export interface Check extends Omit<Run, 'name'> {
  /**
   * The user's own choices of peak, in the order of `compounds`: a peak index, NOT_FOUND, or null
   * to leave the choice to the tool.
   */
  picks: (number | null)[];
}
export const NOT_FOUND = -1;

/** Moves the picks along when compounds are left out. */
export const carryPicks = (
  picks: Check['picks'],
  before: readonly CompoundRow[],
  after: readonly CompoundRow[],
): Check['picks'] =>
  after.map((c, i) => picks[before.length === after.length ? i : before.indexOf(c)] ?? null);

export interface Run {
  name: string;
  /** °C */
  temperature: number;
  /** Pump gradient table: minutes and %B. */
  program: { t: number; b: number }[];
  peaks: Peak[];
}

export const newRun = (n: number, tG: number): Run => ({
  name: `Run ${n}`,
  temperature: 30,
  program: [
    { t: 0, b: 5 },
    { t: tG, b: 95 },
  ],
  peaks: [],
});

export const newProject = (): Project => ({
  format: 'hplc-scout',
  version: 1,
  title: '',
  column: { length: 150, diameter: 4.6, particle: 5 },
  flow: 1,
  dwellVolume: 1,
  t0: null,
  widthKind: 'half-height',
  runs: [newRun(1, 15), newRun(2, 45)],
  compounds: [],
});

/** Problems that stop a calculation, in words the user can act on. */
export function problems(p: Project): string[] {
  const out: string[] = [];
  const positive = (v: number, what: string) => {
    if (!(v > 0)) out.push(`${what} must be a number above zero.`);
  };
  positive(p.column.length, 'Column length');
  positive(p.column.diameter, 'Column inner diameter');
  positive(p.column.particle, 'Particle size');
  positive(p.flow, 'Flow rate');
  if (!(p.dwellVolume >= 0)) out.push('Dwell volume must be zero or more.');
  if (p.t0 !== null && !(p.t0 > 0)) out.push('Dead time must be above zero, or left empty.');
  for (const r of p.runs) out.push(...runProblems(r));
  return out;
}

export function runProblems(r: Pick<Run, 'name' | 'temperature' | 'program'>): string[] {
  const out: string[] = [];
  const pts = r.program;
  if (!Number.isFinite(r.temperature)) out.push(`${r.name}: enter a column temperature.`);
  if (pts.length < 2) out.push(`${r.name}: the gradient needs at least two lines.`);
  else if (pts[0]!.t !== 0) out.push(`${r.name}: the gradient must start at 0 min.`);
  if (pts.some((q) => !(q.b >= 0 && q.b <= 100)))
    out.push(`${r.name}: %B must be between 0 and 100.`);
  if (pts.some((q, i) => !Number.isFinite(q.t) || (i > 0 && !(q.t >= pts[i - 1]!.t)))) {
    out.push(`${r.name}: gradient times must increase down the table.`);
  }
  return out;
}

export const serialise = (p: Project): string => JSON.stringify(p, null, 1);

/** Reads a saved project. Throws an Error with a readable message when the file is not usable. */
export function parseProject(text: string): Project {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('This file is not a saved project (it is not valid JSON).');
  }
  const o = asObject(raw);
  if (o.format !== 'hplc-scout') throw new Error('This file is not a project saved by this tool.');
  if (o.version !== 1) throw new Error('This project was saved by a newer version of the tool.');
  const column = asObject(o.column);
  const readRun = (r: Record<string, unknown>): Omit<Run, 'name'> => ({
    temperature: num(r.temperature),
    program: asArray(r.program, 50).map((q) => ({
      t: num(asObject(q).t),
      b: num(asObject(q).b),
    })),
    peaks: asArray(r.peaks, 1000).map((q, j): Peak => {
      const k = asObject(q);
      const peak: Peak = { name: str(k.name, `Peak ${j + 1}`), tR: num(k.tR) };
      if (k.area !== undefined) peak.area = num(k.area);
      if (k.width !== undefined) peak.width = num(k.width);
      return peak;
    }),
  });
  const runs = asArray(o.runs, 50).map((v, i): Run => {
    const r = asObject(v);
    return { name: str(r.name, `Run ${i + 1}`), ...readRun(r) };
  });
  const compounds = asArray(o.compounds, 1000).map((v): CompoundRow => {
    const c = asObject(v);
    const peaks = asArray(c.peaks, 50);
    return {
      name: str(c.name, 'Compound'),
      peaks: runs.map((r, i) => {
        const n = peaks[i];
        return typeof n === 'number' && Number.isInteger(n) && n >= 0 && n < r.peaks.length
          ? n
          : null;
      }),
    };
  });
  // Absent in projects saved before the check existed, and in those without one.
  let check: Check | undefined;
  if (o.check !== undefined && o.check !== null) {
    const c = asObject(o.check);
    const run = readRun(c);
    const picks = asArray(c.picks, 1000);
    check = {
      ...run,
      picks: compounds.map((_, i) => {
        const n = picks[i];
        return typeof n === 'number' &&
          Number.isInteger(n) &&
          n >= NOT_FOUND &&
          n < run.peaks.length
          ? n
          : null;
      }),
    };
  }
  return {
    format: 'hplc-scout',
    version: 1,
    title: str(o.title, ''),
    column: {
      length: num(column.length),
      diameter: num(column.diameter),
      particle: num(column.particle),
    },
    flow: num(o.flow),
    dwellVolume: num(o.dwellVolume),
    t0: o.t0 === null || o.t0 === undefined ? null : num(o.t0),
    widthKind: o.widthKind === 'baseline' ? 'baseline' : 'half-height',
    runs,
    compounds,
    ...(check && { check }),
  };
}

const DAMAGED = 'This project file is damaged or incomplete.';
function asObject(v: unknown): Record<string, unknown> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new Error(DAMAGED);
  return v as Record<string, unknown>;
}
function asArray(v: unknown, max: number): unknown[] {
  if (!Array.isArray(v) || v.length > max) throw new Error(DAMAGED);
  return v;
}
function num(v: unknown): number {
  // NaN (an emptied field) is saved as null and comes back as NaN, to be reported by problems().
  if (v === null) return NaN;
  if (typeof v !== 'number') throw new Error(DAMAGED);
  return v;
}
const str = (v: unknown, fallback: string): string =>
  typeof v === 'string' ? v.slice(0, 200) : fallback;
