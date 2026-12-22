import { resolution } from '../engine/resolution';
import { toCsv } from '../io/csv';
import type { Analysis } from './analyse';
import type { Conditions, Evaluated, ResolutionMap } from './explore';

const r = (v: number, digits: number): number => Number(v.toFixed(digits));

export function conditionsText(a: Analysis, c: Conditions): string {
  const steps = [
    `${r(c.start, 1)}% B at 0 min`,
    ...(c.step ? [`${r(c.step.b, 1)}% at ${r(c.step.t, 2)} min`] : []),
    `${r(c.end, 1)}% at ${r(c.tG, 2)} min`,
  ];
  return `${steps.join(', ')}${a.thermal ? `, ${r(c.temperature, 1)} °C` : ''}. Dead time ${r(a.t0, 2)} min, dwell time ${r(a.tD, 2)} min, plate number ${Math.round(a.plates)}.`;
}

export const modelsCsv = (a: Analysis): string =>
  toCsv([
    [
      'Compound',
      'log kw',
      'S',
      ...(a.thermal
        ? ['log kw change per degC', 'S change per degC', 'Reference temperature (degC)']
        : []),
      'RMS fit error (%)',
      'Flags',
    ],
    ...a.compounds.map((c) =>
      c.fit
        ? [
            c.name,
            r(c.fit.model.logKw, 5),
            r(c.fit.model.S, 5),
            ...(a.thermal
              ? [r(c.fit.model.dLogKw, 6), r(c.fit.model.dS, 6), r(c.fit.model.tRef, 2)]
              : []),
            c.fit.warnings.includes('exact-fit') ? '' : r(c.fit.rmsPercent, 4),
            c.fit.warnings.join(' '),
          ]
        : [c.name, '', '', ...(a.thermal ? ['', '', ''] : []), '', c.problem ?? ''],
    ),
  ]);

export const predictionCsv = (a: Analysis, e: Evaluated): string =>
  toCsv([
    ['Conditions', conditionsText(a, e.conditions)],
    ['Critical resolution', r(e.criticalRs, 3)],
    [],
    [
      '#',
      'Compound',
      'Predicted RT (min)',
      'Predicted width at base (min)',
      'Rs to next peak',
      'Outside scouted range',
    ],
    ...e.peaks.map((p, i) => {
      const next = e.peaks[i + 1];
      return [
        i + 1,
        a.fitted[p.index]!.name,
        r(p.tR, 4),
        r(p.width, 4),
        next ? r(resolution(p, next), 3) : '',
        e.extrapolated.includes(p.index) ? 'yes' : 'no',
      ];
    }),
  ]);

const AXIS = { end: 'Final %B', start: 'Starting %B', temperature: 'Temperature (degC)' } as const;

export const mapCsv = (m: ResolutionMap): string =>
  toCsv([
    ['Gradient time (min)', AXIS[m.axis], 'Critical resolution', 'Outside scouted range'],
    ...m.ys.flatMap((y, j) =>
      m.xs.map((x, i) => {
        const n = j * m.xs.length + i;
        return [r(x, 3), r(y, 3), r(m.rs[n]!, 3), m.extrapolated[n] ? 'yes' : 'no'];
      }),
    ),
  ]);
