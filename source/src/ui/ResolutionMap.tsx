import { useMemo, useState } from 'preact/hooks';
import type { Ref } from 'preact';
import type { Conditions, MapAxis, ResolutionMap as MapData } from '../app/explore';
import { FONT, INK, MUTED, fmt, ticks } from './chart';

const W = 640;
const H = 420;
const M = { left: 62, right: 14, top: 14, bottom: 48 };
const PW = W - M.left - M.right;
const PH = H - M.top - M.bottom;

/** One hue, light to dark: darker means better separated. */
const BINS: [number, string, string][] = [
  [0.5, '#cce3fd', 'below 0.5'],
  [1, '#9dc8f7', '0.5–1.0'],
  [1.5, '#6aabf1', '1.0–1.5'],
  [2, '#338ced', '1.5–2.0'],
  [2.5, '#2370cd', '2.0–2.5'],
  [3, '#1757ac', '2.5–3.0'],
  [Infinity, '#0e3d7e', '3.0 or more'],
];
const colour = (rs: number): string =>
  (BINS.find(([max]) => rs < max) ?? BINS[BINS.length - 1]!)[1];

export const AXIS_LABEL: Record<MapAxis, string> = {
  end: 'Final %B',
  start: 'Starting %B',
  temperature: 'Temperature (°C)',
};
const AXIS_IN_TEXT: Record<MapAxis, string> = {
  end: 'final %B',
  start: 'starting %B',
  temperature: 'temperature in °C',
};

interface Props {
  map: MapData;
  at: Conditions;
  target: number;
  onPick: (tG: number, y: number) => void;
  svgRef: Ref<SVGSVGElement>;
}

export function ResolutionMapPlot({ map, at, target, onPick, svgRef }: Props) {
  const { xs, ys, rs, extrapolated, axis } = map;
  const [hover, setHover] = useState<number | null>(null);
  const [x0, x1] = [xs[0]!, xs[xs.length - 1]!];
  const [y0, y1] = [ys[0]!, ys[ys.length - 1]!];
  const cw = PW / xs.length;
  const ch = PH / ys.length;
  // Values sit at cell centres.
  const px = (x: number) => M.left + cw / 2 + ((x - x0) / (x1 - x0 || 1)) * (PW - cw);
  const py = (y: number) => M.top + PH - ch / 2 - ((y - y0) / (y1 - y0 || 1)) * (PH - ch);

  const { cells, hatch, outline } = useMemo(() => {
    const cells = [];
    const hatch: string[] = [];
    const outline: string[] = [];
    const good = (i: number, j: number) =>
      i >= 0 && j >= 0 && i < xs.length && j < ys.length && rs[j * xs.length + i]! >= target;
    for (let j = 0; j < ys.length; j++) {
      const top = M.top + PH - (j + 1) * ch;
      for (let i = 0; i < xs.length; i++) {
        const n = j * xs.length + i;
        const left = M.left + i * cw;
        // A slight overlap hides hairline gaps between cells.
        cells.push(
          <rect
            key={n}
            x={left}
            y={top}
            width={cw + 0.6}
            height={ch + 0.6}
            fill={colour(rs[n]!)}
          />,
        );
        if (extrapolated[n]) hatch.push(`M${left} ${top}h${cw}v${ch}h${-cw}z`);
        if (good(i, j)) {
          if (!good(i - 1, j)) outline.push(`M${left} ${top}v${ch}`);
          if (!good(i + 1, j)) outline.push(`M${left + cw} ${top}v${ch}`);
          if (!good(i, j + 1)) outline.push(`M${left} ${top}h${cw}`);
          if (!good(i, j - 1)) outline.push(`M${left} ${top + ch}h${cw}`);
        }
      }
    }
    return { cells, hatch: hatch.join(''), outline: outline.join('') };
  }, [map, target]);

  const cellAt = (e: MouseEvent): number | null => {
    const svg = e.currentTarget as SVGSVGElement;
    const box = svg.getBoundingClientRect();
    const i = Math.floor((((e.clientX - box.left) * W) / box.width - M.left) / cw);
    const j = Math.floor((M.top + PH - ((e.clientY - box.top) * H) / box.height) / ch);
    return i >= 0 && j >= 0 && i < xs.length && j < ys.length ? j * xs.length + i : null;
  };
  // Rounded to what someone would type into a pump.
  const choose = (i: number, j: number) =>
    onPick(Number(xs[i]!.toFixed(1)), Number(ys[j]!.toFixed(1)));
  const pick = (n: number) => choose(n % xs.length, Math.floor(n / xs.length));
  const nearest = (v: number, list: number[]) =>
    list.reduce((b, q, i) => (Math.abs(q - v) < Math.abs(list[b]! - v) ? i : b), 0);

  const onKey = (e: KeyboardEvent) => {
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[
      e.key
    ];
    if (!step) return;
    e.preventDefault();
    const i = Math.min(xs.length - 1, Math.max(0, nearest(at.tG, xs) + step[0]!));
    const j = Math.min(ys.length - 1, Math.max(0, nearest(at[axis], ys) + step[1]!));
    choose(i, j);
  };

  const inside = at.tG >= x0 && at.tG <= x1 && at[axis] >= y0 && at[axis] <= y1;
  const tip =
    hover === null
      ? null
      : {
          left: ((M.left + ((hover % xs.length) + 0.5) * cw) / W) * 100,
          top: ((M.top + PH - (Math.floor(hover / xs.length) + 0.5) * ch) / H) * 100,
        };
  return (
    <div class="chart">
      <div class="plot">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${W} ${H}`}
          xmlns="http://www.w3.org/2000/svg"
          font-family={FONT}
          font-size="13"
          class="map"
          role="application"
          tabindex={0}
          aria-label={`Resolution map: critical resolution against gradient time and ${AXIS_IN_TEXT[axis]}. Arrow keys move the chosen point.`}
          data-testid="map"
          onClick={(e) => {
            const n = cellAt(e);
            if (n !== null) pick(n);
          }}
          onMouseMove={(e) => setHover(cellAt(e))}
          onMouseLeave={() => setHover(null)}
          onKeyDown={onKey}
        >
          <defs>
            <pattern
              id="hatch"
              width="7"
              height="7"
              patternUnits="userSpaceOnUse"
              patternTransform="rotate(45)"
            >
              <rect width="7" height="7" fill="#ffffff" fill-opacity="0.45" />
              <line
                x1="0"
                y1="0"
                x2="0"
                y2="7"
                stroke={INK}
                stroke-opacity="0.45"
                stroke-width="1.6"
              />
            </pattern>
          </defs>
          <g>{cells}</g>
          <path d={hatch} fill="url(#hatch)" />
          <path d={outline} stroke="#ffffff" stroke-width="4" fill="none" stroke-linecap="square" />
          <path d={outline} stroke={INK} stroke-width="1.8" fill="none" stroke-linecap="square" />
          {ticks(x0, x1, 7).map((t) => (
            <g key={t}>
              <line x1={px(t)} x2={px(t)} y1={M.top + PH} y2={M.top + PH + 5} stroke={MUTED} />
              <text x={px(t)} y={M.top + PH + 19} text-anchor="middle" fill={MUTED}>
                {t}
              </text>
            </g>
          ))}
          {ticks(y0, y1, 6).map((t) => (
            <g key={t}>
              <line x1={M.left - 5} x2={M.left} y1={py(t)} y2={py(t)} stroke={MUTED} />
              <text x={M.left - 9} y={py(t) + 4} text-anchor="end" fill={MUTED}>
                {t}
              </text>
            </g>
          ))}
          <text x={M.left + PW / 2} y={H - 8} text-anchor="middle" fill={INK}>
            Gradient time (min)
          </text>
          <text
            transform={`translate(16 ${M.top + PH / 2}) rotate(-90)`}
            text-anchor="middle"
            fill={INK}
          >
            {AXIS_LABEL[axis]}
          </text>
          {inside && (
            <g>
              <circle
                cx={px(at.tG)}
                cy={py(at[axis])}
                r="8"
                fill="none"
                stroke="#ffffff"
                stroke-width="5"
              />
              <circle
                cx={px(at.tG)}
                cy={py(at[axis])}
                r="8"
                fill="none"
                stroke="#c2410c"
                stroke-width="2.5"
              />
            </g>
          )}
        </svg>
        {tip && hover !== null && (
          <div
            class={`tip ${tip.left > 60 ? 'tip-left' : ''}`}
            style={{ left: `${tip.left}%`, top: `${tip.top}%` }}
          >
            <strong>Critical Rs {fmt(rs[hover]!, 2)}</strong>
            <br />
            {fmt(xs[hover % xs.length]!)} min, {AXIS_IN_TEXT[axis]}{' '}
            {fmt(ys[Math.floor(hover / xs.length)]!)}
            {extrapolated[hover] && (
              <>
                <br />
                Outside the scouted range
              </>
            )}
          </div>
        )}
      </div>
      <ul class="legend" aria-label="Critical resolution">
        <li>Critical Rs:</li>
        {BINS.map(([, c, label]) => (
          <li key={c}>
            <svg width="14" height="14" aria-hidden="true">
              <rect width="14" height="14" fill={c} />
            </svg>
            {label}
          </li>
        ))}
        <li>
          <svg width="14" height="14" aria-hidden="true">
            <path d="M0 14L14 0M-3 7L7 -3M7 17L17 7" stroke={INK} stroke-width="1.4" />
          </svg>
          outside the scouted range
        </li>
        <li>
          <svg width="14" height="14" aria-hidden="true">
            <rect x="1" y="1" width="12" height="12" fill="none" stroke={INK} stroke-width="1.8" />
          </svg>
          at or above your target
        </li>
        <li>
          <svg width="14" height="14" aria-hidden="true">
            <circle cx="7" cy="7" r="5" fill="none" stroke="#c2410c" stroke-width="2.5" />
          </svg>
          chosen point
        </li>
      </ul>
    </div>
  );
}
