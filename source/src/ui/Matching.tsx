import { orderChanges } from '../engine/match';
import type { Project } from '../app/project';

export function Matching(props: {
  project: Project;
  setCompounds: (c: Project['compounds']) => void;
  propose: () => void;
}) {
  const { runs, compounds } = props.project;
  const changes = orderChanges(
    compounds,
    runs.map((r) => r.peaks),
  );
  const swapped = new Set(changes.flat());

  /** Gives a peak to a compound. A compound that held it takes the old peak in exchange. */
  const choose = (row: number, run: number, peak: number | null) => {
    const old = compounds[row]?.peaks[run] ?? null;
    props.setCompounds(
      compounds.map((c, i) => {
        const set = (v: number | null) => ({
          ...c,
          peaks: c.peaks.map((p, r) => (r === run ? v : p)),
        });
        if (i === row) return set(peak);
        return peak !== null && c.peaks[run] === peak ? set(old) : c;
      }),
    );
  };

  return (
    <section aria-labelledby="match-h">
      <h2 id="match-h">3. Match peaks between runs</h2>
      <p>
        Each line is one compound. The tool matched equal names, then used peak area and order.
        Please check it: one wrong match makes that compound's prediction meaningless.
      </p>
      {changes.length > 0 && (
        <div class="notice" role="note">
          <strong>Elution order changes between runs</strong> for{' '}
          {changes
            .slice(0, 4)
            .map(([a, b]) => `${compounds[a]?.name} and ${compounds[b]?.name}`)
            .join('; ')}
          {changes.length > 4 && `, and ${changes.length - 4} more pairs`}. This can be real, but it
          is also what a wrong match looks like.
        </div>
      )}
      <div class="scroll">
        <table data-testid="matches">
          <thead>
            <tr>
              <th scope="col">Compound</th>
              {runs.map((r, i) => (
                <th scope="col" key={i}>
                  {r.name || `Run ${i + 1}`}
                </th>
              ))}
              <th scope="col">
                <span class="visually-hidden">Remove</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {compounds.map((c, row) => (
              <tr key={row}>
                <td>
                  <input
                    type="text"
                    aria-label={`Name of compound ${row + 1}`}
                    value={c.name}
                    onInput={(e) => {
                      const name = e.currentTarget.value;
                      props.setCompounds(compounds.map((q, i) => (i === row ? { ...q, name } : q)));
                    }}
                  />
                  {swapped.has(row) && <span class="tag">order changes</span>}
                </td>
                {runs.map((r, run) => (
                  <td key={run}>
                    <select
                      aria-label={`${c.name} in run ${run + 1}`}
                      value={String(c.peaks[run] ?? '')}
                      onChange={(e) =>
                        choose(
                          row,
                          run,
                          e.currentTarget.value === '' ? null : Number(e.currentTarget.value),
                        )
                      }
                    >
                      <option value="">Not found</option>
                      {r.peaks.map((p, i) => (
                        <option key={i} value={String(i)}>
                          {p.tR.toFixed(2)} min · {p.name}
                        </option>
                      ))}
                    </select>
                  </td>
                ))}
                <td>
                  <button
                    type="button"
                    class="quiet"
                    aria-label={`Leave out ${c.name}`}
                    onClick={() => props.setCompounds(compounds.filter((_, i) => i !== row))}
                  >
                    Leave out
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <button type="button" onClick={props.propose}>
        Match again from scratch
      </button>
    </section>
  );
}
