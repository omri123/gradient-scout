// Writes the synthetic example projects in samples/. Usage: node scripts/make-samples.mjs
// The compounds are invented: log kw, S and temperature effects are chosen, retention times are
// simulated with 0.2% random error, and nothing here was measured.
import { writeFile } from 'node:fs/promises';
import { runnerImport } from 'vite';

const load = async (path) => (await runnerImport(path, { configFile: false })).module;
const { eluteModel } = await load('./src/engine/retention.ts');
const { peakWidth } = await load('./src/engine/resolution.ts');
const { rng } = await load('./tests/helpers.ts');

const N = 11000;
const t0 = 1.5;
const dwellVolume = 0.9;
const T_REF = 35;
// name, log kw, S, d(log kw)/dT, dS/dT, area
const COMPOUNDS = [
  ['Impurity A', 1.75, 3.6, -0.006, -0.002, 14],
  ['Impurity B', 2.05, 4.1, -0.012, -0.006, 9],
  ['Impurity C', 2.42, 4.35, -0.005, 0.002, 21],
  ['Impurity D', 2.25, 3.75, -0.014, -0.01, 6],
  ['Main compound', 2.72, 4.45, -0.011, -0.004, 1000],
  ['Impurity E', 2.95, 5.05, -0.006, 0.003, 17],
  ['Impurity F', 2.86, 4.35, -0.013, -0.009, 11],
  ['Impurity G', 3.55, 5.2, -0.009, -0.004, 26],
];

function project(title, seed, runs) {
  const r = rng(seed);
  const data = runs.map(({ tG, temperature }, n) => {
    const program = [
      { t: 0, b: 5 },
      { t: tG, b: 95 },
    ];
    const run = {
      program: program.map((q) => ({ t: q.t, phi: q.b / 100 })),
      t0,
      tD: dwellVolume,
      temperature,
    };
    const peaks = COMPOUNDS.map(([name, logKw, S, dLogKw, dS, area]) => {
      const e = eluteModel({ logKw, S, dLogKw, dS, tRef: T_REF }, run);
      return {
        name,
        tR: Number((e.tR * (1 + 0.002 * r.normal())).toFixed(3)),
        area: Number((area * (1 + 0.02 * r.normal())).toFixed(1)),
        width: Number(
          (
            (peakWidth(N, t0, e.kE) * Math.sqrt(2 * Math.log(2)) * 2 * (1 + 0.03 * r.normal())) /
            4
          ).toFixed(3),
        ),
      };
    }).sort((a, b) => a.tR - b.tR);
    return {
      name: `Run ${n + 1}: ${tG} min${runs.length > 2 ? `, ${temperature} °C` : ''}`,
      temperature,
      program,
      peaks,
    };
  });
  return {
    format: 'hplc-scout',
    version: 1,
    title,
    column: { length: 150, diameter: 4.6, particle: 5 },
    flow: 1,
    dwellVolume,
    t0,
    widthKind: 'half-height',
    runs: data,
    compounds: COMPOUNDS.map(([name]) => ({
      name,
      peaks: data.map((d) => d.peaks.findIndex((p) => p.name === name)),
    })),
  };
}

const two = project('Example: two scouting runs (simulated data)', 7, [
  { tG: 15, temperature: 35 },
  { tG: 45, temperature: 35 },
]);
const four = project('Example: gradient time and temperature (simulated data)', 11, [
  { tG: 15, temperature: 30 },
  { tG: 45, temperature: 30 },
  { tG: 15, temperature: 50 },
  { tG: 45, temperature: 50 },
]);
// A third run of the two-run example, for testing the comparison with a real run.
const check = project('', 23, [{ tG: 25, temperature: 35 }]);
await writeFile('samples/example-two-runs.json', JSON.stringify(two, null, 1) + '\n');
await writeFile('samples/example-temperature.json', JSON.stringify(four, null, 1) + '\n');
for (const [name, run] of [
  ['run-1', two.runs[0]],
  ['run-2', two.runs[1]],
  ['run-check', check.runs[0]],
]) {
  const rows = run.peaks.map((p, n) => [n + 1, p.name, p.tR, p.area, p.width].join(','));
  await writeFile(
    `samples/${name}.csv`,
    `Peak,Name,RT (min),Area,Width at half height (min)\n${rows.join('\n')}\n`,
  );
}
