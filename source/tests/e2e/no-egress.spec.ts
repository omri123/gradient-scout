import { expect, test } from '@playwright/test';

test('page loads under a sub-path and stays on its own origin', async ({ page, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  const foreign: string[] = [];
  const errors: string[] = [];
  page.on('request', (r) => {
    if (/^(https?|wss?):/.test(r.url()) && new URL(r.url()).origin !== origin)
      foreign.push(r.url());
  });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));

  await page.goto('./', { waitUntil: 'networkidle' });
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Gradient Scout');
  expect(foreign).toEqual([]);
  expect(errors).toEqual([]);
});

test('the CSP blocks a request to another origin', async ({ page }) => {
  await page.goto('./');
  const violated = await page.evaluate(async () => {
    const seen = new Promise<string>((done) =>
      document.addEventListener('securitypolicyviolation', (e) => done(e.effectiveDirective), {
        once: true,
      }),
    );
    await fetch('https://example.com/').catch(() => undefined);
    return seen;
  });
  expect(violated).toBe('connect-src');
});
