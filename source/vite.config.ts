import { defineConfig } from 'vitest/config';
import type { Plugin } from 'vite';
import { COUNTER_ACCOUNT, counterEndpoint } from './src/config';

/** The production page may only talk to its own origin, plus one image address if visits are counted. */
export const contentSecurityPolicy = (account: string) =>
  [
    "default-src 'none'",
    "script-src 'self'",
    "style-src 'self'",
    `img-src 'self' data: blob: ${counterEndpoint(account)}`.trim(),
    "font-src 'self'",
    "connect-src 'self'",
    "worker-src 'self'",
    "base-uri 'none'",
    "form-action 'none'",
  ].join('; ');

// Build only: the dev server injects inline styles and scripts for hot reload.
const cspPlugin = (): Plugin => ({
  name: 'csp-meta',
  apply: 'build',
  transformIndexHtml: {
    order: 'post',
    handler: () => [
      {
        tag: 'meta',
        attrs: {
          'http-equiv': 'Content-Security-Policy',
          content: contentSecurityPolicy(COUNTER_ACCOUNT),
        },
        injectTo: 'head-prepend',
      },
    ],
  },
});

export default defineConfig({
  base: './',
  plugins: [cspPlugin()],
  oxc: { jsx: { runtime: 'automatic', importSource: 'preact' } },
  worker: { format: 'es' },
  test: { include: ['tests/unit/**/*.test.ts'] },
});
