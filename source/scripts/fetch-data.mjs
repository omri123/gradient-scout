// Downloads public validation data into data/ (git-ignored). Nothing here is redistributed.
// Usage: node scripts/fetch-data.mjs && python reference/mcmrt_to_json.py   (needs openpyxl)
import { mkdir, writeFile } from 'node:fs/promises';

const FILES = {
  // Zhang et al., Sci. Data 11, 946 (2024), doi:10.1038/s41597-024-03780-5, supplementary tables.
  // Article license CC BY-NC-ND 4.0, so the data is downloaded for checking and never committed.
  'mcmrt.xlsx':
    'https://pmc-oa-opendata.s3.amazonaws.com/PMC11362277.1/41597_2024_3780_MOESM1_ESM.xlsx',
};

const dir = new URL('../data/', import.meta.url);
await mkdir(dir, { recursive: true });
for (const [name, url] of Object.entries(FILES)) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  const body = Buffer.from(await res.arrayBuffer());
  await writeFile(new URL(name, dir), body);
  console.log(`${name}: ${body.length} bytes`);
}
