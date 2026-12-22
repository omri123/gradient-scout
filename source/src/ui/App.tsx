import { useEffect, useMemo, useState } from 'preact/hooks';
import exampleFour from '../../samples/example-temperature.json';
import exampleTwo from '../../samples/example-two-runs.json';
import { analyse } from '../app/analyse';
import {
  carryPicks,
  newProject,
  parseProject,
  problems,
  serialise,
  type Project,
  type Run,
} from '../app/project';
import { COUNTER_ACCOUNT } from '../config';
import { proposeMatches } from '../engine/match';
import { download } from './download';
import { Explore } from './Explore';
import { Feedback } from './Feedback';
import { FileButton } from './fields';
import { Fits } from './Fits';
import { Matching } from './Matching';
import { Methods } from './Methods';
import { Runs } from './Runs';
import { Setup } from './Setup';

export function App() {
  const [project, setProject] = useState<Project>(newProject);
  // Changes when a whole project is replaced, so that every form starts afresh.
  const [generation, setGeneration] = useState(0);
  const [message, setMessage] = useState('');

  const [page, setPage] = useState(location.hash);
  useEffect(() => {
    const go = () => {
      setPage(location.hash);
      scrollTo(0, 0);
    };
    addEventListener('hashchange', go);
    return () => removeEventListener('hashchange', go);
  }, []);
  const methods = page === '#methods';
  const feedback = page === '#feedback';

  const open = (p: Project) => {
    setProject(p);
    setGeneration((g) => g + 1);
    setMessage('');
  };
  const update = (c: Partial<Project>) => setProject((p) => ({ ...p, ...c }));
  /** Matches from scratch. The compounds change, so earlier choices for the check run go too. */
  const rematch = (runs: Run[]) =>
    setProject((p) => ({
      ...p,
      runs,
      compounds: proposeMatches(runs.map((r) => r.peaks)),
      ...(p.check && { check: { ...p.check, picks: [] } }),
    }));

  const withPeaks = project.runs.filter((r) => r.peaks.length > 0).length;
  const issues = problems(project);
  const analysis = useMemo(
    () =>
      withPeaks >= 2 && issues.length === 0 && project.compounds.length > 0
        ? analyse(project)
        : null,
    // Not the title or the check run: neither takes part in the fit.
    [
      project.column,
      project.flow,
      project.dwellVolume,
      project.t0,
      project.widthKind,
      project.runs,
      project.compounds,
    ],
  );

  return (
    <>
      <header>
        <h1>
          Gradient Scout <span class="beta">beta</span>
        </h1>
        <p>
          Free HPLC gradient scouting: fit retention models to your own scouting runs and find a
          gradient. Your data stays in this browser.
        </p>
        <nav class="row no-print" aria-label="Pages">
          <a href="#" aria-current={methods || feedback ? undefined : 'page'}>
            Tool
          </a>
          <a href="#methods" aria-current={methods ? 'page' : undefined}>
            Methods and limitations
          </a>
          <a href="#feedback" aria-current={feedback ? 'page' : undefined}>
            Send feedback
          </a>
        </nav>
        <div class="row no-print" hidden={methods || feedback}>
          <button
            type="button"
            class="primary"
            onClick={() => open(parseProject(JSON.stringify(exampleTwo)))}
          >
            Try with example data
          </button>
          <button type="button" onClick={() => open(parseProject(JSON.stringify(exampleFour)))}>
            Example with temperature
          </button>
          <FileButton
            label="Open a saved project"
            accept=".json,application/json"
            onText={(text) => {
              try {
                open(parseProject(text));
              } catch (e) {
                setMessage((e as Error).message);
              }
            }}
          />
          <button
            type="button"
            onClick={() =>
              download('hplc-scouting-project.json', serialise(project), 'application/json')
            }
          >
            Save project
          </button>
          <button type="button" class="quiet" onClick={() => open(newProject())}>
            Start over
          </button>
        </div>
        {message && <p role="alert">{message}</p>}
      </header>
      <aside class="banner" role="note">
        <strong>This is a beta.</strong> Predicted resolution has not been checked against real peak
        widths, so treat it as a rough guide. This is a scouting aid for early method development.
        It is not validated software and not for GMP or other regulated use. Confirm every
        prediction with a run.
      </aside>
      {methods && <Methods />}
      {feedback && <Feedback />}
      {/* Kept in place behind the Methods page so that nothing entered is lost. */}
      <main key={generation} hidden={methods || feedback}>
        <div class="field title">
          <label for="title">Project name (optional)</label>
          <input
            id="title"
            type="text"
            value={project.title}
            onInput={(e) => update({ title: e.currentTarget.value })}
          />
        </div>
        <Setup project={project} update={update} />
        <Runs
          project={project}
          setRuns={(runs) =>
            update({
              runs,
              compounds: project.compounds.map((c) => ({
                ...c,
                peaks: runs.map((_, i) => c.peaks[i] ?? null),
              })),
            })
          }
          setPeaks={(run, peaks) => {
            const runs = project.runs.map((r, i) => (i === run ? { ...r, peaks } : r));
            rematch(runs);
          }}
          removeRun={(run) =>
            update({
              runs: project.runs.filter((_, i) => i !== run),
              compounds: project.compounds.map((c) => ({
                ...c,
                peaks: c.peaks.filter((_, i) => i !== run),
              })),
            })
          }
        />
        {withPeaks >= 2 && (
          <Matching
            project={project}
            setCompounds={(compounds) =>
              setProject((p) => ({
                ...p,
                compounds,
                ...(p.check && {
                  check: { ...p.check, picks: carryPicks(p.check.picks, p.compounds, compounds) },
                }),
              }))
            }
            propose={() => rematch(project.runs)}
          />
        )}
        {issues.length > 0 && (
          <div class="notice" role="alert">
            <strong>Fix these to see results:</strong>
            <ul>
              {issues.map((i) => (
                <li key={i}>{i}</li>
              ))}
            </ul>
          </div>
        )}
        {withPeaks < 2 && <p class="next">Results appear here once two runs have peaks.</p>}
        {analysis && <Fits analysis={analysis} />}
        {analysis && analysis.fitted.length >= 2 && (
          <Explore
            analysis={analysis}
            project={project}
            setCheck={(check) => setProject(({ check: _, ...p }) => (check ? { ...p, check } : p))}
          />
        )}
        {analysis && analysis.fitted.length < 2 && (
          <p class="next">A resolution map needs at least two fitted compounds.</p>
        )}
        <p class="hint">
          Predictions assume the retention model holds for every compound. It often does not for
          ionisable compounds near their pKa, very early peaks and large molecules. See{' '}
          <a href="#methods">Methods and limitations</a>. Did a prediction match your run, or miss?{' '}
          <a href="#feedback">Tell us</a>.
        </p>
      </main>
      {COUNTER_ACCOUNT && (
        <footer class="hint no-print">
          Visits to this page are counted with{' '}
          <a
            href="https://www.goatcounter.com/help/privacy"
            target="_blank"
            rel="noopener noreferrer"
          >
            GoatCounter
          </a>
          . It is told that the page was opened and which site linked here, and like any web server
          it sees your IP address and browser type. It never receives anything you enter in the
          tool.
        </footer>
      )}
    </>
  );
}
