/** Proposes which peak is which compound across runs. The user confirms or corrects the result. */

export interface MatchPeak {
  name: string;
  tR: number;
  area?: number;
}

export interface CompoundRow {
  name: string;
  /** For each run, the index of this compound's peak, or null when it was not found. */
  peaks: (number | null)[];
}

/** Names a data system gives by itself, such as "Peak 3" or "RT 4.21". */
export const GENERIC = /^(peak|unknown|unk|rt|#|no\.?)?[\s_#-]*[\d.]*$/i;
export const key = (name: string): string => name.trim().toLowerCase().replace(/\s+/g, ' ');

/**
 * Peaks with the same name are the same compound. What is left is matched to the first run by
 * area share and retention order, minimising the total mismatch (assignment problem).
 */
export function proposeMatches(runs: readonly (readonly MatchPeak[])[]): CompoundRow[] {
  const ref = runs.findIndex((r) => r.length > 0);
  if (ref < 0) return [];
  const base = runs[ref] as readonly MatchPeak[];
  const rows: CompoundRow[] = base.map((p, i) => ({
    name: p.name,
    peaks: runs.map((_, r) => (r === ref ? i : null)),
  }));

  runs.forEach((peaks, r) => {
    if (r === ref) return;
    const free = new Set(peaks.map((_, i) => i));
    for (const row of rows) {
      if (GENERIC.test(row.name)) continue;
      const hits = [...free].filter((i) => key((peaks[i] as MatchPeak).name) === key(row.name));
      if (hits.length === 1) {
        row.peaks[r] = hits[0] as number;
        free.delete(hits[0] as number);
      }
    }
    // A named peak in one run is never paired with a differently named peak in another.
    const openRows = rows.filter((row) => row.peaks[r] === null && row.peaks[ref] !== null);
    const openPeaks = [...free];
    const cost = openRows.map((row) => {
      const i = row.peaks[ref] as number;
      return openPeaks.map((j) => {
        const other = peaks[j] as MatchPeak;
        if (!GENERIC.test(row.name) && !GENERIC.test(other.name)) return FORBIDDEN;
        return mismatch(base, i, peaks, j);
      });
    });
    assign(cost).forEach((j, n) => {
      if (j === null || (cost[n]?.[j] ?? FORBIDDEN) >= FORBIDDEN) return;
      (openRows[n] as CompoundRow).peaks[r] = openPeaks[j] as number;
      free.delete(openPeaks[j] as number);
    });
    for (const i of free)
      rows.push({
        name: (peaks[i] as MatchPeak).name,
        peaks: runs.map((_, n) => (n === r ? i : null)),
      });
  });
  return mergeByName(rows);
}

/** Rows added separately from different later runs can turn out to be the same named compound. */
function mergeByName(rows: CompoundRow[]): CompoundRow[] {
  const out: CompoundRow[] = [];
  for (const row of rows) {
    const twin = GENERIC.test(row.name)
      ? undefined
      : out.find(
          (o) =>
            key(o.name) === key(row.name) &&
            o.peaks.every((p, i) => p === null || row.peaks[i] === null),
        );
    if (twin) twin.peaks = twin.peaks.map((p, i) => p ?? row.peaks[i] ?? null);
    else out.push({ ...row, peaks: [...row.peaks] });
  }
  return out;
}

export const FORBIDDEN = 1e6;

function mismatch(a: readonly MatchPeak[], i: number, b: readonly MatchPeak[], j: number): number {
  const place = (r: readonly MatchPeak[], n: number) => {
    const t = (r[n] as MatchPeak).tR;
    return r.length > 1 ? r.filter((p) => p.tR < t).length / (r.length - 1) : 0;
  };
  const share = (r: readonly MatchPeak[], n: number) => {
    const total = r.reduce((s, p) => s + (p.area ?? 0), 0);
    const area = (r[n] as MatchPeak).area;
    return total > 0 && area ? area / total : null;
  };
  const sa = share(a, i);
  const sb = share(b, j);
  const order = 6 * Math.abs(place(a, i) - place(b, j));
  return order + (sa !== null && sb !== null ? 2 * Math.abs(Math.log(sa / sb)) : 0);
}

/** Minimum-cost assignment (Hungarian algorithm with potentials). Returns a column or null per row. */
export function assign(cost: readonly (readonly number[])[]): (number | null)[] {
  const rows = cost.length;
  const cols = cost[0]?.length ?? 0;
  if (rows === 0 || cols === 0) return cost.map(() => null);
  const n = Math.max(rows, cols);
  const c = (i: number, j: number) => (i < rows && j < cols ? (cost[i]![j] as number) : FORBIDDEN);
  const u = new Array<number>(n + 1).fill(0);
  const v = new Array<number>(n + 1).fill(0);
  const p = new Array<number>(n + 1).fill(0);
  const way = new Array<number>(n + 1).fill(0);
  for (let i = 1; i <= n; i++) {
    p[0] = i;
    let j0 = 0;
    const min = new Array<number>(n + 1).fill(Infinity);
    const used = new Array<boolean>(n + 1).fill(false);
    do {
      used[j0] = true;
      const i0 = p[j0]!;
      let delta = Infinity;
      let j1 = 0;
      for (let j = 1; j <= n; j++) {
        if (used[j]) continue;
        const cur = c(i0 - 1, j - 1) - u[i0]! - v[j]!;
        if (cur < min[j]!) {
          min[j] = cur;
          way[j] = j0;
        }
        if (min[j]! < delta) {
          delta = min[j]!;
          j1 = j;
        }
      }
      for (let j = 0; j <= n; j++) {
        if (used[j]) {
          u[p[j]!]! += delta;
          v[j]! -= delta;
        } else min[j]! -= delta;
      }
      j0 = j1;
    } while (p[j0] !== 0);
    do {
      const j1 = way[j0]!;
      p[j0] = p[j1]!;
      j0 = j1;
    } while (j0);
  }
  const out = new Array<number | null>(rows).fill(null);
  for (let j = 1; j <= cols; j++) if (p[j]! <= rows) out[p[j]! - 1] = j - 1;
  return out;
}

/** Rows whose elution order differs between two runs, as pairs of row indices. */
export function orderChanges(
  rows: readonly CompoundRow[],
  runs: readonly (readonly MatchPeak[])[],
): [number, number][] {
  const time = (row: number, run: number): number | null => {
    const i = rows[row]?.peaks[run];
    return i === null || i === undefined ? null : (runs[run]?.[i]?.tR ?? null);
  };
  const pairs: [number, number][] = [];
  for (let a = 0; a < rows.length; a++) {
    for (let b = a + 1; b < rows.length; b++) {
      const signs = new Set<number>();
      runs.forEach((_, r) => {
        const ta = time(a, r);
        const tb = time(b, r);
        if (ta !== null && tb !== null && ta !== tb) signs.add(Math.sign(tb - ta));
      });
      if (signs.size > 1) pairs.push([a, b]);
    }
  }
  return pairs;
}
