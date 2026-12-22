import { useMemo, useState } from 'preact/hooks';
import type { Ref } from 'preact';
import type { Analysis } from '../app/analyse';
import { horizon, type Evaluated } from '../app/explore';
import { resolution } from '../engine/resolution';
import { FONT, GRID, INK, MUTED, fmt, ticks } from './chart';

const W = 900;
const H = 320;
const M = { left: 16, right: 16, top: 62, bottom: 46 };
const PW = W - M.left - M.right;
const PH = H - M.top - M.bottom;
const LINE = '#2370cd';
const CRITICAL = '#f47230';

interface Props {
  analysis: Analysis;
  result: Evaluated;
  useAreas: boolean;
  svgRef: Ref<SVGSVGElement>;
}

export function Chromatogram({ analysis, result, useAreas, svgRef }: Props) {
  const limit = horizon(analysis, result.conditions);
  const peaks = result.peaks.filter((p) => p.tR <= limit);
  // The critical pair is drawn only when both of its peaks are on the plot.
  const criticalAt = result.criticalAt + 1 < peaks.length ? result.criticalAt : -1;
  const [hover, setHover] = useState<number | null>(null);
  const tMax = Math.min(limit, result.runTime) * 1.04;
  const x = (t: number) => M.left + (t / tMax) * PW;

  const { line, fills, tops } = useMemo(() => {
    const shapes = peaks.map((p) => {
      const sigma = p.width / 4;
      const share = analysis.fitted[p.index]?.areaShare;
      return { t: p.tR, sigma, h: (useAreas && share ? share : 1) / sigma };
    });
    const at = (t: number) =>
      shapes.reduce((s, q) => {
        const z = (t - q.t) / q.sigma;
        return Math.abs(z) > 6 ? s : s + q.h * Math.exp(-0.5 * z * z);
      }, 0);
    // An even grid, plus points around each apex so that narrow peaks keep their height.
    const times = Array.from({ length: 1201 }, (_, i) => (i / 1200) * tMax);
    for (const q of shapes) for (let k = -12; k <= 12; k++) times.push(q.t + (k / 3) * q.sigma);
    const samples = times
      .filter((t) => t >= 0 && t <= tMax)
      .sort((a, b) => a - b)
      .map((t) => [t, at(t)] as const);
    const max = Math.max(...samples.map((s) => s[1]), 1e-9);
    const y = (v: number) => M.top + PH - (v / max) * PH;
    const line = samples
      .map(([t, v], i) => `${i ? 'L' : 'M'}${x(t).toFixed(1)} ${y(v).toFixed(1)}`)
      .join('');
    const fill = (i: number) => {
      const q = shapes[i]!;
      const part = samples.filter(([t]) => Math.abs(t - q.t) <= 2.2 * q.sigma);
      if (part.length < 2) return '';
      return `M${x(part[0]![0]).toFixed(1)} ${M.top + PH}${part.map(([t, v]) => `L${x(t).toFixed(1)} ${y(v).toFixed(1)}`).join('')}L${x(part[part.length - 1]![0]).toFixed(1)} ${M.top + PH}Z`;
    };
    return {
      line,
      fills: criticalAt >= 0 ? [fill(criticalAt), fill(criticalAt + 1)] : [],
      tops: shapes.map((q) => y(at(q.t))),
    };
  }, [result, useAreas]);

  // Number each peak, raising a label that would touch the one before it.
  const labels: { x: number; row: number }[] = [];
  peaks.forEach((p) => {
    const lx = x(p.tR);
    let row = 0;
    while (row < 2 && labels.some((l) => l.row === row && Math.abs(l.x - lx) < 17)) row++;
    labels.push({ x: lx, row });
  });

  const onMove = (e: MouseEvent) => {
    const box = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
    const mx = ((e.clientX - box.left) * W) / box.width;
    let best: number | null = null;
    peaks.forEach((p, i) => {
      if (
        Math.abs(x(p.tR) - mx) < 24 &&
        (best === null || Math.abs(x(p.tR) - mx) < Math.abs(x(peaks[best]!.tR) - mx))
      )
        best = i;
    });
    setHover(best);
  };
  const name = (i: number) => analysis.fitted[peaks[i]!.index]!.name;

  return (
    <div class="chart">
      <div class="plot wide">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${W} ${H}`}
          xmlns="http://www.w3.org/2000/svg"
          font-family={FONT}
          font-size="13"
          role="img"
          aria-label={`Predicted chromatogram with ${peaks.length} peaks. The table below lists them.`}
          data-testid="chromatogram"
          onMouseMove={onMove}
          onMouseLeave={() => setHover(null)}
        >
          {ticks(0, tMax, 9).map((t) => (
            <g key={t}>
              <line x1={x(t)} x2={x(t)} y1={M.top} y2={M.top + PH} stroke={GRID} />
              <text x={x(t)} y={M.top + PH + 18} text-anchor="middle" fill={MUTED}>
                {t}
              </text>
            </g>
          ))}
          {fills.map((d, i) => (
            <path key={i} d={d} fill={CRITICAL} fill-opacity="0.45" />
          ))}
          <path d={line} fill="none" stroke={LINE} stroke-width="1.8" stroke-linejoin="round" />
          <line x1={M.left} x2={W - M.right} y1={M.top + PH} y2={M.top + PH} stroke={MUTED} />
          {labels.map((l, i) => (
            <g key={i}>
              <line
                x1={l.x}
                x2={l.x}
                y1={M.top - 6 - l.row * 15}
                y2={Math.max(M.top - 4, tops[i]! - 3)}
                stroke={GRID}
              />
              <text
                x={l.x}
                y={M.top - 9 - l.row * 15}
                text-anchor="middle"
                fill={INK}
                font-weight={
                  criticalAt >= 0 && (i === criticalAt || i === criticalAt + 1) ? 700 : 400
                }
              >
                {i + 1}
              </text>
            </g>
          ))}
          <text x={M.left + PW / 2} y={H - 6} text-anchor="middle" fill={INK}>
            Time (min)
          </text>
          {criticalAt >= 0 && (
            <g>
              <rect x={M.left} y={3} width="12" height="12" fill={CRITICAL} fill-opacity="0.45" />
              <text x={M.left + 18} y={14} fill={INK}>
                {`Critical pair: ${name(criticalAt)} (${criticalAt + 1}) and ${name(criticalAt + 1)} (${criticalAt + 2}), Rs ${fmt(result.criticalRs, 2)}`}
              </text>
            </g>
          )}
        </svg>
        {hover !== null && peaks[hover] && (
          <div
            class={`tip ${x(peaks[hover]!.tR) > W * 0.6 ? 'tip-left' : ''}`}
            style={{ left: `${(x(peaks[hover]!.tR) / W) * 100}%`, top: '30%' }}
          >
            <strong>
              {hover + 1}. {name(hover)}
            </strong>
            <br />
            {fmt(peaks[hover]!.tR, 2)} min, width {fmt(peaks[hover]!.width, 2)} min
            {hover + 1 < peaks.length && (
              <>
                <br />
                Rs to next peak {fmt(resolution(peaks[hover]!, peaks[hover + 1]!), 2)}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
