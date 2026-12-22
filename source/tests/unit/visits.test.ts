import { expect, test } from 'vitest';
import { visitUrl } from '../../src/app/visits';
import { contentSecurityPolicy } from '../../vite.config';

const visit = { host: 'omri123.github.io', referrer: '', automated: false };

test('a visit carries only a fixed page name and the origin of the linking site', () => {
  expect(visitUrl('acct', visit)).toBe('https://acct.goatcounter.com/count?p=%2Fgradient-scout');
  const url = new URL(
    visitUrl('acct', { ...visit, referrer: 'https://forum.example/private/thread?user=7' })!,
  );
  expect(Object.fromEntries(url.searchParams)).toEqual({
    p: '/gradient-scout',
    r: 'https://forum.example',
  });
});

test('nothing is counted without an account, in local copies, or in automated browsers', () => {
  expect(visitUrl('', visit)).toBeNull();
  expect(visitUrl('acct', { ...visit, host: 'localhost:4173' })).toBeNull();
  expect(visitUrl('acct', { ...visit, automated: true })).toBeNull();
});

test('own pages and unreadable referrers are not reported as linking sites', () => {
  for (const referrer of [
    'https://omri123.github.io/other/',
    'not a url',
    'android-app://com.example',
  ])
    expect(visitUrl('acct', { ...visit, referrer })).not.toContain('r=');
});

test('the security policy opens one image address, and only when visits are counted', () => {
  expect(contentSecurityPolicy('')).not.toContain('https:');
  const open = contentSecurityPolicy('acct')
    .split('; ')
    .filter((d) => d.includes('https:'));
  expect(open).toEqual(["img-src 'self' data: blob: https://acct.goatcounter.com/count"]);
});
