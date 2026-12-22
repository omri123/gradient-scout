/** Small Levenberg-Marquardt least-squares minimiser with a forward-difference Jacobian. */
export interface LMResult {
  x: number[];
  /** Sum of squared residuals. */
  cost: number;
}

export function levenbergMarquardt(
  residuals: (x: number[]) => number[],
  start: readonly number[],
  { maxIterations = 200, tolerance = 1e-14 } = {},
): LMResult {
  const n = start.length;
  const sumSq = (r: number[]) => r.reduce((s, v) => s + v * v, 0);
  let x = [...start];
  let r = residuals(x);
  let cost = sumSq(r);
  let lambda = 1e-3;

  for (let iter = 0; iter < maxIterations && cost > 1e-24; iter++) {
    const J = x.map((xj, j) => {
      const h = 1e-6 * Math.max(1, Math.abs(xj));
      const moved = [...x];
      moved[j] = xj + h;
      const rj = residuals(moved);
      return rj.map((v, i) => (v - (r[i] as number)) / h);
    });
    const A = J.map((ja) => J.map((jb) => ja.reduce((s, v, i) => s + v * (jb[i] as number), 0)));
    const g = J.map((ja) => ja.reduce((s, v, i) => s + v * (r[i] as number), 0));

    let improved = false;
    let gain = 0;
    while (lambda < 1e12) {
      const damped = A.map((row, i) =>
        row.map((v, j) => (i === j ? v + lambda * Math.max(v, 1e-12) : v)),
      );
      const step = solve(
        damped,
        g.map((v) => -v),
      );
      if (step) {
        const next = x.map((v, i) => v + (step[i] as number));
        const rn = residuals(next);
        const cn = sumSq(rn);
        if (Number.isFinite(cn) && cn < cost) {
          gain = cost - cn;
          x = next;
          r = rn;
          cost = cn;
          lambda = Math.max(lambda / 10, 1e-12);
          improved = true;
          break;
        }
      }
      lambda *= 10;
    }
    if (!improved || gain < tolerance * cost) break;
  }
  if (x.length !== n) throw new Error('dimension changed');
  return { x, cost };
}

/** Gaussian elimination with partial pivoting. Returns null for a singular system. */
export function solve(A: readonly (readonly number[])[], b: readonly number[]): number[] | null {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i] as number]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let i = c + 1; i < n; i++) if (Math.abs(M[i]![c]!) > Math.abs(M[p]![c]!)) p = i;
    [M[c], M[p]] = [M[p]!, M[c]!];
    const pivot = M[c]![c]!;
    if (!(Math.abs(pivot) > 1e-300)) return null;
    for (let i = c + 1; i < n; i++) {
      const f = M[i]![c]! / pivot;
      for (let j = c; j <= n; j++) M[i]![j]! -= f * M[c]![j]!;
    }
  }
  const x = new Array<number>(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let s = M[i]![n]!;
    for (let j = i + 1; j < n; j++) s -= M[i]![j]! * x[j]!;
    x[i] = s / M[i]![i]!;
  }
  return x;
}
