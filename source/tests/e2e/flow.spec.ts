import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

/** Every test here also fails on any request to another origin and on any page error. */
let foreign: string[];
let errors: string[];
test.beforeEach(async ({ page, baseURL }) => {
  foreign = [];
  errors = [];
  const origin = new URL(baseURL!).origin;
  page.on('request', (r) => {
    if (/^(https?|wss?):/.test(r.url()) && new URL(r.url()).origin !== origin)
      foreign.push(r.url());
  });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto('./');
});
test.afterEach(() => {
  expect(foreign).toEqual([]);
  expect(errors).toEqual([]);
});

const criticalRs = async (page: Page) =>
  Number(/Critical Rs ([\d.]+)/.exec(await page.getByTestId('readout').innerText())![1]);
async function saved(page: Page, button: string): Promise<{ name: string; body: Buffer }> {
  const [d] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: button }).click(),
  ]);
  return { name: d.suggestedFilename(), body: readFileSync(await d.path()) };
}

test('example data: fits, suggestion, map, chromatogram and exports', async ({ page }) => {
  await page.getByRole('button', { name: 'Try with example data' }).click();
  await expect(page.getByTestId('fits').locator('tbody tr')).toHaveCount(8);
  await expect(page.getByTestId('suggestion-fastest')).toContainText('Predicted critical Rs');
  await expect(page.getByTestId('prediction').locator('tbody tr')).toHaveCount(8);

  // Clicking the map and moving with the arrow keys both change the chosen conditions.
  const time = page.getByLabel('Gradient time (min)', { exact: true });
  const before = await time.inputValue();
  await page.getByTestId('map').click({ position: { x: 250, y: 60 } });
  await expect(time).not.toHaveValue(before);
  const clicked = Number(await time.inputValue());
  await page.getByTestId('map').press('ArrowRight');
  await expect.poll(async () => Number(await time.inputValue())).toBeGreaterThan(clicked);

  // Typed conditions, with a decimal comma.
  await page.getByLabel('Starting %B').fill('5');
  await page.getByLabel('Final %B', { exact: true }).last().fill('95');
  await time.fill('30,0');
  await expect(page.getByText('5% B at 0 min, 95% at 30 min')).toBeVisible();
  const shown = await criticalRs(page);

  const csv = await saved(page, 'Prediction (CSV)');
  expect(csv.name).toBe('prediction.csv');
  const text = csv.body.toString();
  expect(text).toContain('Main compound');
  expect(Number(/Critical resolution,([\d.]+)/.exec(text)![1])).toBeCloseTo(shown, 1);
  expect((await saved(page, 'Fitted models (CSV)')).body.toString().split('\r\n')).toHaveLength(10);
  expect((await saved(page, 'Map (CSV)')).body.toString().split('\r\n').length).toBe(45 * 30 + 2);
  for (const [button, minimum] of [
    ['Map (PNG)', 20_000],
    ['Chromatogram (PNG)', 10_000],
  ] as const) {
    const png = (await saved(page, button)).body;
    expect(png.subarray(1, 4).toString()).toBe('PNG');
    expect(png.length).toBeGreaterThan(minimum);
  }
});

test('own data: paste, open a file, correct a match, save and re-open', async ({ page }) => {
  const paste = (run: number) =>
    readFileSync(`samples/run-${run}.csv`, 'utf8').replaceAll(',', '\t');
  const run1 = page.getByTestId('run-1');
  const run2 = page.getByTestId('run-2');
  await run1.getByLabel('Paste the peak table for run 1').fill(paste(1));
  await expect(run1.getByLabel('Retention time')).toHaveValue('2');
  await expect(run1.getByText('8 peaks read')).toBeVisible();
  await run1.getByRole('button', { name: 'Use these peaks' }).click();
  await expect(page.getByText('Results appear here once two runs have peaks.')).toBeVisible();

  await run2.getByLabel('Or open a CSV or text file').setInputFiles('samples/run-2.csv');
  await run2.getByRole('button', { name: 'Use these peaks' }).click();
  await expect(page.getByTestId('matches').locator('tbody tr')).toHaveCount(8);
  await expect(page.getByTestId('prediction').locator('tbody tr')).toHaveCount(8);

  // Picking a peak that belongs to another compound swaps the two, and the order change is flagged.
  const a = page.getByLabel('Impurity A in run 2');
  const b = page.getByLabel('Impurity B in run 2');
  const [wasA, wasB] = [await a.inputValue(), await b.inputValue()];
  await a.selectOption(wasB);
  await expect(b).toHaveValue(wasA);
  await expect(page.getByText('Elution order changes between runs')).toBeVisible();
  await page.getByRole('button', { name: 'Match again from scratch' }).click();
  await expect(a).toHaveValue(wasA);

  const rs = await criticalRs(page);
  const file = await saved(page, 'Save project');
  await page.getByRole('button', { name: 'Start over' }).click();
  await expect(page.getByTestId('prediction')).toHaveCount(0);
  await page
    .getByLabel('Open a saved project')
    .setInputFiles({ name: 'p.json', mimeType: 'application/json', buffer: file.body });
  await expect(page.getByTestId('prediction').locator('tbody tr')).toHaveCount(8);
  expect(await criticalRs(page)).toBe(rs);
});

test('check a prediction: enter a run, correct a match, share, save and re-open', async ({
  page,
}) => {
  await page.getByRole('button', { name: 'Try with example data' }).click();
  const check = page.getByTestId('check');
  const rs = await criticalRs(page);
  await check.getByRole('button', { name: 'Enter a run to compare' }).click();
  // Starts from the chosen conditions.
  const time = check.getByLabel('Your run, line 2, time');
  await expect(time).toHaveValue(
    await page.getByLabel('Gradient time (min)', { exact: true }).inputValue(),
  );
  await check.getByLabel('Your run, line 1, %B').fill('5');
  await time.fill('25');
  await check.getByLabel('Your run, line 2, %B').fill('95');
  await check.getByLabel('Or open a CSV or text file').setInputFiles('samples/run-check.csv');
  await check.getByRole('button', { name: 'Use these peaks' }).click();
  await expect(check.getByTestId('comparison').locator('tbody tr')).toHaveCount(8);
  await expect(check.getByTestId('check-readout')).toContainText('Retention times off by 0.');
  await expect(check.getByTestId('check-readout')).toContainText('Critical Rs predicted');
  expect(await criticalRs(page)).toBe(rs); // the models did not move

  const summary = check.getByLabel('Summary to share');
  await expect(summary).toHaveValue(/Peaks compared: 8 of 8/);
  await expect(summary).not.toHaveValue(/Impurity|Main compound/);
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await check.getByRole('button', { name: 'Copy the summary' }).click();
  await expect(check.getByText('Copied.')).toBeVisible();
  // The clipboard uses the line endings of the system.
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied.replaceAll('\r\n', '\n')).toBe(await summary.inputValue());

  await check.getByLabel('Peak of Impurity A in your run').selectOption('-1');
  await expect(check.getByText('Not found in your run:')).toBeVisible();
  await expect(summary).toHaveValue(/Peaks compared: 7 of 8/);

  // An unusable gradient is explained and the rest of the page stays.
  await time.fill('');
  await expect(check.getByRole('alert')).toContainText('gradient times must increase');
  await expect(page.getByTestId('prediction')).toBeVisible();
  await time.fill('25');

  // Leaving out another compound keeps the choice with its own compound.
  await page.getByRole('button', { name: 'Leave out Impurity B' }).click();
  await expect(check.getByLabel('Peak of Impurity A in your run')).toHaveValue('-1');
  await expect(check.getByTestId('comparison').locator('tbody tr')).toHaveCount(7);

  const file = await saved(page, 'Save project');
  await page.getByRole('button', { name: 'Start over' }).click();
  await expect(check).toHaveCount(0);
  await page
    .getByLabel('Open a saved project')
    .setInputFiles({ name: 'p.json', mimeType: 'application/json', buffer: file.body });
  await expect(summary).toHaveValue(/Peaks compared: 6 of 7/);
  await check.getByRole('button', { name: 'Remove this comparison' }).click();
  await expect(check.getByTestId('comparison')).toHaveCount(0);
});

test('mistakes are explained instead of breaking the page', async ({ page }) => {
  await page
    .getByLabel('Open a saved project')
    .setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('hello') });
  await expect(page.getByRole('alert')).toContainText('not a saved project');
  await page.getByRole('button', { name: 'Try with example data' }).click();
  await page.getByLabel('Flow rate').fill('');
  await expect(page.getByRole('alert')).toContainText('Flow rate must be a number above zero.');
  await expect(page.getByTestId('prediction')).toHaveCount(0);
  await page.getByLabel('Flow rate').fill('1');
  await expect(page.getByTestId('prediction')).toBeVisible();
  // A gradient too weak to elute everything.
  await page.getByLabel('Starting %B').fill('0');
  await page.getByLabel('Final %B', { exact: true }).last().fill('5');
  await expect(page.getByText('Not eluted in a practical time')).toBeVisible();
  await expect(page.getByTestId('prediction').getByText('not eluted')).not.toHaveCount(0);
  await page.getByLabel('Dead time t0').fill('30');
  await expect(page.getByTestId('fits')).toContainText('Elutes at or before the dead time');
});

test('temperature example, change of slope, and the Methods page', async ({ page }) => {
  await page.getByRole('button', { name: 'Example with temperature' }).click();
  await expect(page.getByTestId('fits')).toContainText('per °C');
  await expect(page.getByLabel('Map gradient time against')).toHaveValue('temperature');
  await expect(page.getByTestId('suggestion-best')).toContainText('°C');
  await page.getByLabel('Also look for a gradient with one change of slope').check();
  await expect(
    page.getByTestId('suggestion-step').or(page.getByText('brings no clear gain here')),
  ).toBeVisible();

  await page.getByRole('link', { name: 'Methods and limitations' }).first().click();
  await expect(page.getByTestId('methods')).toContainText('Snyder');
  await expect(page.getByTestId('methods')).not.toContainText('**');
  await expect(page.getByTestId('map')).toBeHidden();
  await page.getByRole('link', { name: 'Send feedback' }).click();
  await expect(page.getByTestId('feedback').getByRole('link')).toHaveCount(4);
  await expect(page.getByTestId('methods')).toHaveCount(0);
  await page.getByRole('link', { name: 'Tool', exact: true }).click();
  await expect(page.getByTestId('map')).toBeVisible();
});

test('works by keyboard alone', async ({ page }) => {
  for (let i = 0; i < 4; i++) await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Try with example data' })).toBeFocused();
  await page.keyboard.press('Enter');
  const map = page.getByTestId('map');
  await expect(map).toBeVisible();
  let reached = false;
  for (let i = 0; i < 120 && !reached; i++) {
    await page.keyboard.press('Tab');
    reached = await map.evaluate((m) => m === document.activeElement);
  }
  expect(reached).toBe(true);
  const time = page.getByLabel('Gradient time (min)', { exact: true });
  const before = await time.inputValue();
  await page.keyboard.press('ArrowRight');
  await expect(time).not.toHaveValue(before);
});

test('fits a phone screen without sideways scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Try with example data' }).click();
  await expect(page.getByTestId('prediction')).toBeVisible();
  const check = page.getByTestId('check');
  await check.getByRole('button', { name: 'Enter a run to compare' }).click();
  await check.getByLabel('Or open a CSV or text file').setInputFiles('samples/run-check.csv');
  await check.getByRole('button', { name: 'Use these peaks' }).click();
  await expect(check.getByTestId('comparison')).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(0);
});
