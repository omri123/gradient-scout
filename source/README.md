# Gradient Scout: source code

TypeScript, with [Preact](https://preactjs.com/) for the page. There is no server: everything runs in the browser.

| Folder | What is in it |
|---|---|
| `src/engine/` | The chemistry and the numerics: retention model, gradient elution, fitting, peak matching, resolution. Start here to review the calculations. |
| `src/app/` | What the page computes from a project: analysis, suggested gradient, exports |
| `src/io/` | Reading and writing peak tables |
| `src/ui/` | The page itself |
| `tests/` | Unit tests, and browser tests of the whole page |
| `reference/` | Independent Python solution that the engine is tested against |
| `samples/` | Simulated example data |
| `docs/` | [Methods with references](docs/METHODS.md) and [validation results](docs/VALIDATION.md) |

## Run it
Needs Node 22 or newer. In this folder:

```
npm ci
npm run dev        # development server
npm run typecheck
npm test           # unit tests
npm run e2e        # browser tests (first: npx playwright install chromium)
npm run build      # writes dist/
npm run format     # formats the code
```

One test compares predictions with published measurements that cannot be redistributed, and is skipped without them. To run it, first use `node scripts/fetch-data.mjs`, then `python reference/mcmrt_to_json.py` (needs `openpyxl`).

License: [MIT](../LICENSE).
