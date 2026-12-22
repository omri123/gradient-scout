import { FEEDBACK_FORM } from '../config';

const ISSUES = 'https://github.com/omri123/gradient-scout/issues/new';

export function Feedback() {
  return (
    <main>
      <section aria-labelledby="feedback-h" data-testid="feedback">
        <h2 id="feedback-h">Send feedback</h2>
        <p>
          The most useful thing you can send is a comparison: fit two of your runs, predict a third
          you have already measured, and say how far off the retention times and the critical
          resolution were. Good results help as much as bad ones.
        </p>
        <ul>
          <li>
            <a href={`${ISSUES}?template=prediction.yml`} target="_blank" rel="noopener noreferrer">
              Report how a prediction compared with a real run
            </a>
          </li>
          <li>
            <a href={`${ISSUES}?template=problem.yml`} target="_blank" rel="noopener noreferrer">
              Report a problem or suggest a change
            </a>
          </li>
        </ul>
        <p>
          Both open a form on GitHub, which needs a free GitHub account.{' '}
          {FEEDBACK_FORM ? (
            <>
              No account? Use the{' '}
              <a href={FEEDBACK_FORM} target="_blank" rel="noopener noreferrer">
                feedback form
              </a>{' '}
              instead. Its answers are not published.
            </>
          ) : (
            'If you found this page through a forum post, you can also reply there.'
          )}
        </p>
        <div class="notice" role="note">
          <strong>What you write on GitHub is public.</strong> Nothing you enter in the tool is sent
          along. Leave out compound names, structures and anything else that is confidential.
        </div>
      </section>
    </main>
  );
}
