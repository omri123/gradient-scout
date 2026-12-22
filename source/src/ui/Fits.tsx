import type { Analysis } from '../app/analyse';
import type { FitWarning } from '../engine/fit';

export const WARNINGS: Record<FitWarning, string> = {
  'not-retained':
    'Barely retained: elutes close to the dead time, so its prediction is unreliable.',
  'weakly-retained':
    'Starts with k below 10, so it moves before the gradient acts. S is uncertain. A lower starting %B helps.',
  'no-gradient-information': 'Eluted inside the gradient in fewer than two runs, so S is a guess.',
  'poor-fit': 'The runs disagree with the model by more than 1%. Check the peak matching.',
  'unusual-S': 'S is unusual for a small molecule. Check the peak matching.',
  ambiguous: 'Two different models fit equally well. Another run would settle it.',
  'exact-fit': '',
};

export function Fits({ analysis: a }: { analysis: Analysis }) {
  const exact = a.fitted.some((c) => c.fit.warnings.includes('exact-fit'));
  return (
    <section aria-labelledby="fits-h">
      <h2 id="fits-h">4. Fitted retention models</h2>
      {a.notes.map((n) => (
        <div class="notice" role="note" key={n}>
          {n}
        </div>
      ))}
      <p>
        Dead time {a.t0.toFixed(2)} min ({a.t0Source}). Plate number{' '}
        {Math.round(a.plates / 100) * 100} (
        {a.platesSource === 'measured widths'
          ? `median from ${a.widthCount} measured widths`
          : 'estimated from the column, because no peak widths were given'}
        ).
        {exact &&
          ` ${a.thermal ? 'Four' : 'Two'} runs always fit perfectly, so the error column cannot show a problem. One more run would test the model.`}
      </p>
      <div class="scroll">
        <table data-testid="fits">
          <thead>
            <tr>
              <th scope="col">Compound</th>
              <th scope="col" class="num">
                log kw
              </th>
              <th scope="col" class="num">
                S
              </th>
              {a.thermal && (
                <th scope="col" class="num">
                  Δlog kw per °C
                </th>
              )}
              {a.thermal && (
                <th scope="col" class="num">
                  ΔS per °C
                </th>
              )}
              <th scope="col" class="num">
                Fit error (%)
              </th>
              <th scope="col">Remarks</th>
            </tr>
          </thead>
          <tbody>
            {a.compounds.map((c, i) => {
              const remarks = c.fit?.warnings.map((w) => WARNINGS[w]).filter(Boolean) ?? [];
              return (
                <tr key={i} class={c.fit ? undefined : 'failed'}>
                  <th scope="row">{c.name}</th>
                  {c.fit ? (
                    <>
                      <td class="num">{c.fit.model.logKw.toFixed(2)}</td>
                      <td class="num">{c.fit.model.S.toFixed(2)}</td>
                      {a.thermal && <td class="num">{c.fit.model.dLogKw.toFixed(4)}</td>}
                      {a.thermal && <td class="num">{c.fit.model.dS.toFixed(4)}</td>}
                      <td class="num">
                        {c.fit.warnings.includes('exact-fit') ? '–' : c.fit.rmsPercent.toFixed(2)}
                      </td>
                      <td>{remarks.length ? `⚠ ${remarks.join(' ')}` : 'OK'}</td>
                    </>
                  ) : (
                    <td colSpan={a.thermal ? 6 : 4}>⚠ Not modelled. {c.problem}</td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {a.thermal && <p class="hint">log kw and S are given at the mean run temperature.</p>}
    </section>
  );
}
