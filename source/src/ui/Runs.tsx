import { useId, useMemo, useState } from 'preact/hooks';
import { newRun, type Project, type Run } from '../app/project';
import {
  detectMapping,
  readPeaks,
  readTable,
  type Mapping,
  type Peak,
  type Role,
} from '../io/peakTable';
import { FileButton, NumberField, SelectField } from './fields';

interface Props {
  project: Project;
  setRuns: (runs: Run[]) => void;
  setPeaks: (run: number, peaks: Peak[]) => void;
  removeRun: (run: number) => void;
}

export function Runs({ project, setRuns, setPeaks, removeRun }: Props) {
  const { runs } = project;
  const change = (i: number, c: Partial<Run>) =>
    setRuns(runs.map((r, n) => (n === i ? { ...r, ...c } : r)));
  const add = () => {
    const last = runs[runs.length - 1];
    const fresh = newRun(runs.length + 1, 30);
    setRuns([
      ...runs,
      last
        ? { ...fresh, temperature: last.temperature, program: last.program.map((q) => ({ ...q })) }
        : fresh,
    ]);
  };
  return (
    <section aria-labelledby="runs-h">
      <h2 id="runs-h">2. Scouting runs</h2>
      <p>
        Enter at least two runs of the same sample. Two gradients that differ about threefold in
        time, from the same start to the same end %B, work best. A third run lets the tool check the
        fit.
      </p>
      <div class="runs">
        {runs.map((r, i) => (
          <RunCard
            key={i}
            index={i}
            run={r}
            change={(c) => change(i, c)}
            setPeaks={(peaks) => setPeaks(i, peaks)}
            remove={runs.length > 2 ? () => removeRun(i) : undefined}
          />
        ))}
      </div>
      <button type="button" onClick={add}>
        Add a run
      </button>
    </section>
  );
}

function RunCard(props: {
  index: number;
  run: Run;
  change: (c: Partial<Run>) => void;
  setPeaks: (peaks: Peak[]) => void;
  remove?: (() => void) | undefined;
}) {
  const { run, change, index } = props;
  return (
    <fieldset class="card" data-testid={`run-${index + 1}`}>
      <legend>Run {index + 1}</legend>
      <div class="grid">
        <div class="field">
          <label for={`run-name-${index}`}>Label</label>
          <input
            id={`run-name-${index}`}
            type="text"
            value={run.name}
            onInput={(e) => change({ name: e.currentTarget.value })}
          />
        </div>
        <NumberField
          label="Column temperature"
          unit="°C"
          value={run.temperature}
          onChange={(temperature) => change({ temperature })}
        />
      </div>

      <GradientTable
        run={`run ${index + 1}`}
        program={run.program}
        onChange={(program) => change({ program })}
      />
      <PeakInput run={`run ${index + 1}`} peaks={run.peaks} onChange={props.setPeaks} />
      {props.remove && (
        <button type="button" class="quiet danger" onClick={props.remove}>
          Remove run {index + 1}
        </button>
      )}
    </fieldset>
  );
}

const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

export function GradientTable(props: {
  /** What to call the run in labels, such as "run 1". */
  run: string;
  program: Run['program'];
  onChange: (program: Run['program']) => void;
}) {
  const { program, onChange } = props;
  const setPoint = (n: number, c: Partial<{ t: number; b: number }>) =>
    onChange(program.map((q, k) => (k === n ? { ...q, ...c } : q)));
  const addPoint = () => {
    const last = program[program.length - 1];
    onChange([...program, { t: (last?.t ?? 0) + 5, b: last?.b ?? 95 }]);
  };
  return (
    <>
      <h3>Gradient table</h3>
      <table class="compact">
        <thead>
          <tr>
            <th scope="col">Time (min)</th>
            <th scope="col">%B</th>
            <th scope="col">
              <span class="visually-hidden">Remove</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {program.map((q, n) => (
            <tr key={n}>
              <td>
                <NumberField
                  hideLabel
                  label={`${capital(props.run)}, line ${n + 1}, time`}
                  value={q.t}
                  onChange={(t) => setPoint(n, { t })}
                />
              </td>
              <td>
                <NumberField
                  hideLabel
                  label={`${capital(props.run)}, line ${n + 1}, %B`}
                  value={q.b}
                  onChange={(b) => setPoint(n, { b })}
                />
              </td>
              <td>
                {program.length > 2 && n > 0 && (
                  <button
                    type="button"
                    class="quiet"
                    aria-label={`Remove line ${n + 1} of ${props.run}`}
                    onClick={() => onChange(program.filter((_, k) => k !== n))}
                  >
                    Remove
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <button type="button" class="quiet" onClick={addPoint}>
        Add a line
      </button>
      <small class="hint">Leave out the final wash and re-equilibration.</small>
    </>
  );
}

export function PeakInput(props: {
  run: string;
  peaks: Peak[];
  onChange: (peaks: Peak[]) => void;
}) {
  const { peaks } = props;
  const [importing, setImporting] = useState(false);
  return (
    <>
      <h3>Peaks</h3>
      {peaks.length > 0 && !importing && (
        <details>
          <summary>{peaks.length} peaks</summary>
          <PeakList peaks={peaks} />
        </details>
      )}
      {peaks.length === 0 || importing ? (
        <PeakImport
          run={props.run}
          onDone={(next) => {
            props.onChange(next);
            setImporting(false);
          }}
          onCancel={peaks.length > 0 ? () => setImporting(false) : undefined}
        />
      ) : (
        <button type="button" onClick={() => setImporting(true)}>
          Replace peaks
        </button>
      )}
    </>
  );
}

function PeakList({ peaks }: { peaks: Peak[] }) {
  return (
    <div class="scroll">
      <table>
        <thead>
          <tr>
            <th scope="col">Name</th>
            <th scope="col" class="num">
              RT (min)
            </th>
            <th scope="col" class="num">
              Area
            </th>
            <th scope="col" class="num">
              Width (min)
            </th>
          </tr>
        </thead>
        <tbody>
          {peaks.map((p, i) => (
            <tr key={i}>
              <td>{p.name}</td>
              <td class="num">{p.tR.toFixed(3)}</td>
              <td class="num">{p.area ?? '–'}</td>
              <td class="num">{p.width === undefined ? '–' : Number(p.width.toPrecision(3))}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const ROLES: [Role, string][] = [
  ['name', 'Name'],
  ['tR', 'Retention time'],
  ['area', 'Area'],
  ['width', 'Width'],
];

function PeakImport(props: {
  run: string;
  onDone: (peaks: Peak[]) => void;
  onCancel?: (() => void) | undefined;
}) {
  const [text, setText] = useState('');
  const [mapping, setMapping] = useState<Mapping>({
    name: null,
    tR: null,
    area: null,
    width: null,
  });
  const table = useMemo(() => readTable(text), [text]);
  const { peaks, skipped } = useMemo(() => readPeaks(table, mapping), [table, mapping]);
  const load = (t: string) => {
    setText(t);
    setMapping(detectMapping(readTable(t)));
  };
  const id = useId();
  return (
    <div class="import">
      <label for={id}>Paste the peak table for {props.run}</label>
      <textarea
        id={id}
        rows={5}
        spellcheck={false}
        value={text}
        placeholder={'Name\tRT\tArea\tWidth\nCaffeine\t4.21\t10520\t0.08'}
        onInput={(e) => load(e.currentTarget.value)}
      />
      <div class="row">
        <FileButton
          label="Or open a CSV or text file"
          accept=".csv,.tsv,.txt,text/csv,text/plain"
          onText={load}
        />
        {props.onCancel && (
          <button type="button" class="quiet" onClick={props.onCancel}>
            Cancel
          </button>
        )}
      </div>
      {table.rows.length > 0 && (
        <>
          <p class="hint">Check that each column was recognised:</p>
          <div class="grid small">
            {ROLES.map(([role, label]) => (
              <SelectField
                key={role}
                label={label}
                value={String(mapping[role] ?? '')}
                options={[
                  ['', role === 'tR' ? 'Choose a column' : 'None'],
                  ...table.headers.map((h, i): [string, string] => [String(i), h]),
                ]}
                onChange={(v) => setMapping({ ...mapping, [role]: v === '' ? null : Number(v) })}
              />
            ))}
          </div>
          {peaks.length > 0 && <PeakList peaks={peaks.slice(0, 5)} />}
          <p aria-live="polite">
            {peaks.length} peaks read{peaks.length > 5 ? ' (first five shown)' : ''}.
            {skipped > 0 &&
              ` ${skipped} ${skipped === 1 ? 'row has' : 'rows have'} no retention time and will be left out.`}
          </p>
          <button
            type="button"
            class="primary"
            disabled={peaks.length === 0}
            onClick={() => props.onDone(peaks)}
          >
            Use these peaks
          </button>
        </>
      )}
    </div>
  );
}
