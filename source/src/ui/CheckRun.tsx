import { useMemo, useRef, useState } from 'preact/hooks';
import type { Analysis } from '../app/analyse';
import { compare, samePair, summaryText, type Comparison, type CriticalPair } from '../app/check';
import type { Conditions } from '../app/explore';
import { programOf } from '../app/explore';
import { NOT_FOUND, runProblems, type Check, type Project } from '../app/project';
import { FEEDBACK_FORM } from '../config';
import { fmt } from './chart';
import { ISSUES } from './Feedback';
import { NumberField } from './fields';
import { GradientTable, PeakInput } from './Runs';

interface Props {
  analysis: Analysis;
  project: Project;
  /** The conditions shown on the map, or null while they are not usable. */
  chosen: Conditions | null;
  setCheck: (check: Check | undefined) => void;
}

export function CheckRun({ analysis: a, project, chosen, setCheck }: Props) {
  const { check } = project;
  const gradient = (c: Conditions): Pick<Check, 'program' | 'temperature'> => ({
    program: programOf(c).map((q) => ({ t: q.t, b: Number((100 * q.phi).toFixed(2)) })),
    temperature: a.thermal ? c.temperature : a.modelTemperature,
  });
  const change = (c: Partial<Check>) => check && setCheck({ ...check, ...c });
  const issues = check ? runProblems({ ...check, name: 'Your run' }) : [];
  const result = useMemo(
    () =>
      check && check.peaks.length > 0 && issues.length === 0 ? compare(a, project, check) : null,
    [a, check, project.widthKind],
  );

  return (
    <section aria-labelledby="check-h" data-testid="check" class={check ? undefined : 'no-print'}>
      <h2 id="check-h">7. Check a prediction</h2>
      <p>
        Ran a gradient on the same column and instrument? Enter it here with its peak table to see
        how close the prediction came. This run is only compared, and never changes the fitted
        models.
      </p>
      {!check && (
        <button
          type="button"
          disabled={!chosen}
          onClick={() => chosen && setCheck({ ...gradient(chosen), peaks: [], picks: [] })}
        >
          Enter a run to compare
        </button>
      )}
      {check && (
        <>
          <fieldset class="card">
            <legend>Your run</legend>
            <p class="hint">
              Filled in from the conditions chosen above. Change it to what you actually ran.
            </p>
            <div class="grid">
              <NumberField
                label="Column temperature of your run"
                unit="°C"
                value={check.temperature}
                onChange={(temperature) => change({ temperature })}
              />
            </div>
            <GradientTable
              run="your run"
              program={check.program}
              onChange={(program) => change({ program })}
            />
            {chosen && (
              <button type="button" class="quiet" onClick={() => change(gradient(chosen))}>
                Use the conditions chosen above
              </button>
            )}
            <PeakInput
              run="your run"
              peaks={check.peaks}
              onChange={(peaks) => change({ peaks, picks: [] })}
            />
            <button type="button" class="quiet danger" onClick={() => setCheck(undefined)}>
              Remove this comparison
            </button>
          </fieldset>
          {issues.length > 0 && (
            <div class="notice" role="alert">
              {issues.map((i) => (
                <p key={i}>{i}</p>
              ))}
            </div>
          )}
          {result && (
            <Result a={a} project={project} check={check} result={result} change={change} />
          )}
        </>
      )}
    </section>
  );
}

function Result(props: {
  a: Analysis;
  project: Project;
  check: Check;
  result: Comparison;
  change: (c: Partial<Check>) => void;
}) {
  const { a, project, check, result: c } = props;
  const found = c.rows.filter((r) => r.peak !== null);
  const missing = c.rows.filter((r) => r.peak === null);
  const byTime = found.filter((r) => r.matchedBy === 'time').length;
  const nameOf = (i: number) => a.compounds[i]!.name;
  const pair = (x: CriticalPair) => `${fmt(x.rs, 2)} (${x.pair.map(nameOf).join(' and ')})`;

  const choose = (compound: number, value: string) => {
    const peak = value === 'auto' ? null : Number(value);
    props.change({
      picks: a.compounds.map((_, i) => {
        if (i === compound) return peak;
        const old = check.picks[i] ?? null;
        // A peak belongs to one compound. The one that held it is matched afresh.
        return peak !== null && peak !== NOT_FOUND && old === peak ? null : old;
      }),
    });
  };

  return (
    <>
      <h3>Predicted and measured</h3>
      {found.length === 0 ? (
        <p aria-live="polite">
          No measured peak lies near a predicted one. Check the gradient and the peak table, or
          choose the peaks below.
        </p>
      ) : (
        <div aria-live="polite" data-testid="check-readout">
          <p class="big">
            Retention times off by {fmt(c.medianError!, 1)}% (median)
            <span> · largest {fmt(c.largestError!, 1)}%</span>
          </p>
          {c.predicted && (
            <p>
              Critical Rs predicted {pair(c.predicted)}
              {c.measured
                ? `, measured ${pair(c.measured)}. ${
                    samePair(c.predicted, c.measured)
                      ? 'The same pair is critical in both.'
                      : 'A different pair turned out to be critical.'
                  }`
                : '. To compare it with your run, the peak table needs a width for every peak.'}
            </p>
          )}
          {c.widthRatio !== null && (
            <p>
              Measured peaks are typically {fmt(c.widthRatio, 2)} times as wide as predicted. Widths
              are read as {project.widthKind === 'half-height' ? 'half-height' : 'baseline'} widths,
              as set for the scouting runs.
            </p>
          )}
        </div>
      )}
      {byTime > 0 && (
        <div class="notice" role="note">
          <strong>Check the matches.</strong> {byTime} {byTime === 1 ? 'peak was' : 'peaks were'}{' '}
          matched by closeness to the predicted time, which can make the prediction look better than
          it is.
        </div>
      )}
      {missing.length > 0 && found.length > 0 && (
        <div class="notice" role="note">
          <strong>Not found in your run:</strong> {missing.map((r) => r.name).join(', ')}. If a
          compound hides under another peak, the real critical resolution is lower than the measured
          one shown here.
        </div>
      )}
      {c.extra.length > 0 && (
        <p class="hint">
          Measured peaks that belong to no fitted compound:{' '}
          {c.extra.map((i) => `${check.peaks[i]!.tR.toFixed(2)} min`).join(', ')}. They are left out
          of the comparison.
        </p>
      )}
      {!c.sameOrder && (
        <div class="notice" role="note">
          <strong>The peaks came out in a different order than predicted.</strong> This can be real,
          but it is also what a wrong match looks like.
        </div>
      )}
      {c.shifted && (
        <div class="notice" role="note">
          <strong>Every peak is off in the same direction.</strong> A wrong dwell volume or dead
          time often does this, and so does a change of column, flow rate or mobile phase.
        </div>
      )}
      {c.otherTemperature && (
        <div class="notice" role="note">
          The models describe {fmt(a.modelTemperature, 0)} °C and take no account of temperature, so
          part of the difference comes from that.
        </div>
      )}
      {c.repeatsScouting && (
        <div class="notice" role="note">
          This is the same gradient as one of your scouting runs. It shows how repeatable your runs
          are, but does not test a prediction.
        </div>
      )}
      <div class="scroll">
        <table data-testid="comparison">
          <thead>
            <tr>
              <th scope="col">Compound</th>
              <th scope="col">Peak in your run</th>
              <th scope="col" class="num">
                Predicted RT
              </th>
              <th scope="col" class="num">
                Measured RT
              </th>
              <th scope="col" class="num">
                Difference
              </th>
              <th scope="col" class="num">
                Predicted width
              </th>
              <th scope="col" class="num">
                Measured width
              </th>
            </tr>
          </thead>
          <tbody>
            {c.rows.map((r) => {
              const pick = check.picks[r.compound] ?? null;
              return (
                <tr key={r.compound}>
                  <th scope="row">
                    {r.name}
                    {r.extrapolated && <span class="tag">outside scouted range</span>}
                  </th>
                  <td>
                    <select
                      aria-label={`Peak of ${r.name} in your run`}
                      value={pick === null ? 'auto' : String(pick)}
                      onChange={(e) => choose(r.compound, e.currentTarget.value)}
                    >
                      <option value="auto">
                        Automatic:{' '}
                        {pick !== null
                          ? 'let the tool match'
                          : r.peak === null
                            ? 'not found'
                            : `${r.measuredTR!.toFixed(2)} min, by ${r.matchedBy}`}
                      </option>
                      <option value={String(NOT_FOUND)}>Not found</option>
                      {check.peaks.map((k, i) => (
                        <option key={i} value={String(i)}>
                          {k.tR.toFixed(2)} min · {k.name}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td class="num">{Number.isFinite(r.tR) ? fmt(r.tR, 2) : 'not eluted'}</td>
                  <td class="num">{r.measuredTR === null ? '–' : fmt(r.measuredTR, 2)}</td>
                  <td class="num">
                    {r.errorPercent === null
                      ? '–'
                      : `${r.errorPercent > 0 ? '+' : ''}${r.errorPercent.toFixed(1)}%`}
                  </td>
                  <td class="num">{Number.isFinite(r.width) ? fmt(r.width, 2) : '–'}</td>
                  <td class="num">{r.measuredWidth === null ? '–' : fmt(r.measuredWidth, 2)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p class="hint">Times and widths in minutes. Widths are at the base of the peak.</p>
      {found.length > 0 && <Share text={summaryText(a, project, check, c)} />}
    </>
  );
}

/** The summary is shown in full before anything is copied. Nothing is sent from here. */
function Share({ text }: { text: string }) {
  const box = useRef<HTMLTextAreaElement>(null);
  const [copied, setCopied] = useState('');
  const copy = () => {
    const selectIt = () => {
      box.current?.select();
      setCopied('Press Ctrl+C or ⌘C to copy the selected text.');
    };
    if (!navigator.clipboard) return selectIt();
    navigator.clipboard.writeText(text).then(() => setCopied('Copied.'), selectIt);
  };
  return (
    <div class="no-print">
      <h3>Tell us how it did</h3>
      <p>
        Real comparisons are the best way to find out how far this tool can be trusted, above all
        for resolution. This summary has no compound names, run labels or project name. Read it,
        copy it and paste it into a form. Nothing is sent unless you do.
      </p>
      <div class="field">
        <label for="check-summary">Summary to share</label>
        <textarea id="check-summary" ref={box} rows={10} readOnly value={text} />
      </div>
      <div class="row">
        <button type="button" onClick={copy}>
          Copy the summary
        </button>
        {FEEDBACK_FORM && (
          <a href={FEEDBACK_FORM} target="_blank" rel="noopener noreferrer">
            Feedback form (not published)
          </a>
        )}
        <a href={`${ISSUES}?template=prediction.yml`} target="_blank" rel="noopener noreferrer">
          GitHub form (public)
        </a>
        <span role="status">{copied}</span>
      </div>
    </div>
  );
}
