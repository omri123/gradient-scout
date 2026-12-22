import { expect, test } from 'vitest';
import { contentSecurityPolicy } from '../../vite.config';

const CSP = contentSecurityPolicy('');

test('CSP allows no origin other than the app itself', () => {
  expect(CSP).toContain("default-src 'none'");
  expect(CSP).toContain("connect-src 'self'");
  expect(CSP).not.toMatch(/https?:|\*|unsafe/);
});
