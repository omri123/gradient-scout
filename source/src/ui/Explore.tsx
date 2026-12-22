import { useMemo, useRef, useState } from 'preact/hooks';
import type { Analysis } from '../app/analyse';
import {
  defaultConditions,
  evaluate,
  horizon,
  programOf,
  resolutionMap,
  suggest,
  suggestStep,
  type Conditions,
  type MapAxis,
  type Suggestion,
} from '../app/explore';
import type { Check, Project } from '../app/project';
import { conditionsText, modelsCsv, mapCsv, predictionCsv } from '../app/exports';
import { resolution } from '../engine/resolution';
import { CheckRun } from './CheckRun';
import { Chromatogram } from './Chromatogram';
import { fmt } from './chart';
import { download, svgToPng } from './download';
import { NumberField, SelectField } from './fields';
import { AXIS_LABEL, ResolutionMapPlot } from './ResolutionMap';

export function Explore({
  analysis: a,
  project,
  setCheck,
}: {
  analysis: Analysis;
  project: Project;
  setCheck: (check: Check | undefined) => void;
}) {
  const [target, setTarget] = useState(1.5);
  const [axis, setAxis] = useState<MapAxis>(a.thermal ? 'temperature' : 'end');
  const goal = target > 0 ? target : 1.5;
  const suggestions = useMemo(() => suggest(a, goal), [a, goal]);
  const [trySteps, setTrySteps] = useState(false);
  const step = useMemo(
    () => (trySteps ? suggestStep(a, goal, suggestions) : null),
    [a, goal, suggestions, trySteps],
  );
  const [chosen, setChosen] = useState<Conditions | null>(null);
  const at = chosen ?? suggestions[0]?.result.conditions ?? defaultConditions(a);
  const [useAreas, setUseAreas] = useState(false);
  const mapRef = useRef<SVGSVGElement>(null);
  const chromRef = useRef<SVGSVGElement>(null);
  const [exportError, setExportError] = useState('');

  const usable =
    at.tG > 0 &&
    [at.start, at.end].every((b) => b >= 0 && b <= 100) &&
    Number.isFinite(at.temperature);
  const shownAxis: MapAxis = axis === 'temperature' && !a.thermal ? 'end' : axis;
  const map = useMemo(
    () => (usable ? resolutionMap(a, at, shownAxis) : null),
    [
      a,
      shownAxis,
      usable,
      ...(['start', 'end', 'temperature'] as const).map((k) => (k === shownAxis ? 0 : at[k])),
    ],
  );
  const result = useMemo(() => (usable ? evaluate(a, at) : null), [a, at, usable]);
  const late = result ? result.peaks.filter((p) => !(p.tR <= horizon(a, at))) : [];
  const set = (c: Partial<Conditions>) => {
    const { step: _, ...linear } = at;
    setChosen({ ...linear, ...c });
  };
  const png = (svg: SVGSVGElement | null, name: string) => {
    if (!svg) return;
    setExportError('');
    svgToPng(svg).then(
      (b) => download(name, b),
      (e: Error) => setExportError(e.message),
    );
  };
  const axes: [MapAxis, string][] = [
    ['end', AXIS_LABEL.end],
    ['start', AXIS_LABEL.start],
  ];
  if (a.thermal) axes.push(['temperature', AXIS_LABEL.temperature]);

  return (
    <>
      <section aria-labelledby="suggest-h">
        <h2 id="suggest-h">5. Suggested gradient</h2>
        <div class="grid small">
          <NumberField
            label="Target critical resolution"
            value={target}
            onChange={setTarget}
            hint="1.5 separates two similar peaks to the baseline. 2.0 leaves some margin."
          />
        </div>
        {suggestions.length === 0 && (
          <p>
            Your runs hold %B constant, so there is no gradient range to search. Set conditions by
            hand below.
          </p>
        )}
        {suggestions.length > 0 && suggestions[0]!.kind === 'best' && (
          <div class="notice" role="note">
            No linear gradient in the explored range is predicted to hold Rs {fmt(goal, 1)}. The
            best one found is below. Consider another column, solvent or temperature.
          </div>
        )}
        <div class="cards">
          {[...suggestions, ...(step ? [step] : [])].map((s) => (
            <SuggestionCard
              key={s.kind}
              s={s}
              a={a}
              goal={goal}
              show={() => setChosen(s.result.conditions)}
            />
          ))}
        </div>
        <label class="check no-print">
          <input
            type="checkbox"
            checked={trySteps}
            onChange={(e) => setTrySteps(e.currentTarget.checked)}
          />{' '}
          Also look for a gradient with one change of slope
        </label>
        {trySteps && !step && (
          <p aria-live="polite">
            A change of slope brings no clear gain here: less than 10% in time, or 0.2 in
            resolution.
          </p>
        )}
      </section>

      <section aria-labelledby="map-h">
        <h2 id="map-h">6. Resolution map and predicted chromatogram</h2>
        <p>
          Click the map, or type conditions, to see the predicted chromatogram. Darker means better
          separated.
        </p>
        <div class="split">
          <div>
            <SelectField
              label="Map gradient time against"
              value={shownAxis}
              options={axes}
              onChange={setAxis}
            />
            {map && (
              <ResolutionMapPlot
                map={map}
                at={at}
                target={goal}
                svgRef={mapRef}
                onPick={(tG, y) => set({ tG, [shownAxis]: y })}
              />
            )}
          </div>
          <div>
            <h3>Chosen conditions</h3>
            <div class="grid small">
              <NumberField
                label="Starting %B"
                value={at.start}
                onChange={(start) => set({ start })}
              />
              <NumberField label="Final %B" value={at.end} onChange={(end) => set({ end })} />
              <NumberField
                label="Gradient time"
                unit="min"
                value={at.tG}
                onChange={(tG) => set({ tG })}
              />
              {a.thermal && (
                <NumberField
                  label="Temperature"
                  unit="°C"
                  value={at.temperature}
                  onChange={(temperature) => set({ temperature })}
                />
              )}
            </div>
            {at.step && (
              <p class="hint">
                Includes a corner at {fmt(at.step.t)} min and {fmt(at.step.b)} %B. The map shows
                linear gradients only, and changing a value here goes back to a linear gradient.
              </p>
            )}
            {result ? (
              <div aria-live="polite" data-testid="readout">
                <p class="big">
                  Critical Rs {fmt(result.criticalRs, 2)}
                  {late.length === 0 && <span> · last peak out at {fmt(result.runTime)} min</span>}
                </p>
                {late.length > 0 && (
                  <div class="notice" role="note">
                    <strong>Not eluted in a practical time:</strong>{' '}
                    {late.map((p) => a.fitted[p.index]!.name).join(', ')}. Raise the final %B. These
                    peaks are left off the chromatogram.
                  </div>
                )}
                {result.extrapolated.length > 0 && (
                  <div class="notice" role="note">
                    <strong>Outside the scouted range</strong> for{' '}
                    {result.extrapolated
                      .slice(0, 5)
                      .map((i) => a.fitted[i]!.name)
                      .join(', ')}
                    {result.extrapolated.length > 5 &&
                      ` and ${result.extrapolated.length - 5} more`}
                    . On published data, such predictions were often wrong by several percent. Treat
                    this one as a guess.
                  </div>
                )}
              </div>
            ) : (
              <p>Enter a gradient time above zero and %B values between 0 and 100.</p>
            )}
          </div>
        </div>

        {result && (
          <>
            <h3>Predicted chromatogram</h3>
            <p class="hint">{conditionsText(a, at)}</p>
            <label class="check">
              <input
                type="checkbox"
                checked={useAreas}
                onChange={(e) => setUseAreas(e.currentTarget.checked)}
              />{' '}
              Scale peaks by measured area (small impurities may vanish)
            </label>
            <Chromatogram analysis={a} result={result} useAreas={useAreas} svgRef={chromRef} />
            <div class="scroll">
              <table data-testid="prediction">
                <thead>
                  <tr>
                    <th scope="col" class="num">
                      #
                    </th>
                    <th scope="col">Compound</th>
                    <th scope="col" class="num">
                      RT (min)
                    </th>
                    <th scope="col" class="num">
                      Width at base (min)
                    </th>
                    <th scope="col" class="num">
                      Rs to next
                    </th>
                    <th scope="col">Remarks</th>
                  </tr>
                </thead>
                <tbody>
                  {result.peaks.map((p, i) => {
                    const next = result.peaks[i + 1];
                    return (
                      <tr
                        key={p.index}
                        class={
                          i === result.criticalAt || i === result.criticalAt + 1
                            ? 'critical'
                            : undefined
                        }
                      >
                        <td class="num">{i + 1}</td>
                        <th scope="row">{a.fitted[p.index]!.name}</th>
                        <td class="num">{late.includes(p) ? 'not eluted' : fmt(p.tR, 2)}</td>
                        <td class="num">{late.includes(p) ? '–' : fmt(p.width, 2)}</td>
                        <td class="num">{next ? fmt(resolution(p, next), 2) : '–'}</td>
                        <td>
                          {[
                            i === result.criticalAt ? 'Critical pair with the next peak' : '',
                            result.extrapolated.includes(p.index)
                              ? 'Outside the scouted range'
                              : '',
                          ]
                            .filter(Boolean)
                            .join('. ')}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <h3 class="no-print">Take it with you</h3>
            <div class="row no-print">
              <button type="button" onClick={() => window.print()}>
                Print a method summary
              </button>
              <button
                type="button"
                onClick={() => download('prediction.csv', predictionCsv(a, result), 'text/csv')}
              >
                Prediction (CSV)
              </button>
              <button
                type="button"
                onClick={() => download('models.csv', modelsCsv(a), 'text/csv')}
              >
                Fitted models (CSV)
              </button>
              {map && (
                <button
                  type="button"
                  onClick={() => download('resolution-map.csv', mapCsv(map), 'text/csv')}
                >
                  Map (CSV)
                </button>
              )}
              <button type="button" onClick={() => png(mapRef.current, 'resolution-map.png')}>
                Map (PNG)
              </button>
              <button type="button" onClick={() => png(chromRef.current, 'chromatogram.png')}>
                Chromatogram (PNG)
              </button>
            </div>
            {exportError && <p role="alert">{exportError}</p>}
          </>
        )}
      </section>

      <CheckRun analysis={a} project={project} chosen={usable ? at : null} setCheck={setCheck} />
    </>
  );
}

const TITLES: Record<Suggestion['kind'], string> = {
  fastest: 'Fastest that meets the target',
  best: 'Best separation',
  step: 'With one change of slope',
};

function SuggestionCard({
  s,
  a,
  goal,
  show,
}: {
  s: Suggestion;
  a: Analysis;
  goal: number;
  show: () => void;
}) {
  const r = s.result;
  const pair =
    r.criticalAt >= 0
      ? [r.peaks[r.criticalAt]!, r.peaks[r.criticalAt + 1]!].map((p) => a.fitted[p.index]!.name)
      : [];
  return (
    <article class="card" data-testid={`suggestion-${s.kind}`}>
      <h3>{TITLES[s.kind]}</h3>
      <table class="compact">
        <thead>
          <tr>
            <th scope="col" class="num">
              Time (min)
            </th>
            <th scope="col" class="num">
              %B
            </th>
          </tr>
        </thead>
        <tbody>
          {programOf(r.conditions).map((q, i) => (
            <tr key={i}>
              <td class="num">{fmt(q.t)}</td>
              <td class="num">{fmt(q.phi * 100)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {a.thermal && <p>Column at {fmt(r.conditions.temperature, 0)} °C</p>}
      <p>
        Predicted critical Rs <strong>{fmt(r.criticalRs, 2)}</strong>
        {pair.length === 2 && ` (${pair[0]} and ${pair[1]})`}. The last peak is out at{' '}
        {fmt(r.runTime)} min.
      </p>
      <p>
        If the gradient time is off by 5%
        {a.thermal ? ', a %B by 1 or the temperature by 1 °C' : ' or a %B by 1'}, the predicted Rs
        stays at {fmt(s.worstRs, 2)} or more
        {s.meetsTarget ? `, at or above your target of ${fmt(goal, 1)}` : ''}.
        {r.extrapolated.length > 0 &&
          ' Some peaks are outside the scouted range, so this is less certain.'}
      </p>
      <button type="button" class="no-print" onClick={show}>
        Show on the map
      </button>
    </article>
  );
}
