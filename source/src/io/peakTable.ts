/** Reads peak tables pasted from, or exported by, a chromatography data system. */

export type Role = 'name' | 'tR' | 'area' | 'width';
export type Mapping = Record<Role, number | null>;

export interface RawTable {
  headers: string[];
  rows: string[][];
}

export interface Peak {
  name: string;
  /** min */
  tR: number;
  area?: number;
  /** In the table's own convention (baseline or half height), min. */
  width?: number;
}

const HEADERS: Record<Role, RegExp> = {
  tR: /^(r\.?\s*t\.?|t\s*r|ret(ention|\.)?[\s_.]*(time)?|time)\b|retention/i,
  name: /\b(name|compound|component|analyte|peak\s*id|substance|identity)\b/i,
  area: /\barea\b/i,
  width: /\bwidth\b|\bfwhm\b|^w(50|h|0\.5|½)?\b/i,
};

/** Parses "1.23", "1,23" and "1,234.5". Returns NaN for anything that is not a plain number. */
export function parseNumber(text: string): number {
  let s = text.trim().replace(/[\s\u00a0]/g, '');
  if (/^[-+]?\d{1,3}(,\d{3})+\.\d+$/.test(s)) s = s.replace(/,/g, '');
  else if (/^[-+]?\d{1,3}(\.\d{3})+,\d+$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^[-+]?\d*,\d+$/.test(s)) s = s.replace(',', '.');
  return /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(s) ? Number(s) : NaN;
}

function splitLine(line: string, delimiter: string): string[] {
  const cells: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i] as string;
    if (quoted) {
      if (c === '"' && line[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && cell.trim() === '') {
      quoted = true;
      cell = '';
    } else if (c === delimiter) {
      cells.push(cell.trim());
      cell = '';
    } else cell += c;
  }
  cells.push(cell.trim());
  return cells;
}

/** Tab wins, then semicolon (used where the decimal mark is a comma), then comma. */
function detectDelimiter(lines: string[]): string {
  for (const d of ['\t', ';', ',']) {
    if (lines.filter((l) => splitLine(l, d).length > 1).length >= Math.max(1, lines.length / 2))
      return d;
  }
  return '\t';
}

export function readTable(text: string): RawTable {
  const lines = text
    .replace(/^\ufeff/, '')
    .split(/\r\n|\r|\n/)
    .filter((l) => l.trim() !== '');
  if (lines.length === 0) return { headers: [], rows: [] };
  const delimiter = detectDelimiter(lines);
  const cells = lines.map((l) => splitLine(l, delimiter));

  // Exports often start with lines about the sample, so look for the row that names a time column.
  const headerAt = cells.findIndex(
    (r) => r.length > 1 && r.some((c) => HEADERS.tR.test(c) && Number.isNaN(parseNumber(c))),
  );
  const body = headerAt >= 0 ? cells.slice(headerAt + 1) : cells;
  const width = Math.max(
    ...body.map((r) => r.length),
    headerAt >= 0 ? (cells[headerAt] as string[]).length : 0,
  );
  const headers = Array.from(
    { length: width },
    (_, i) => (headerAt >= 0 && cells[headerAt]?.[i]) || `Column ${i + 1}`,
  );
  return { headers, rows: body.map((r) => Array.from({ length: width }, (_, i) => r[i] ?? '')) };
}

export function detectMapping(table: RawTable): Mapping {
  const mapping: Mapping = { name: null, tR: null, area: null, width: null };
  const used = new Set<number>();
  for (const role of ['tR', 'name', 'width', 'area'] as const) {
    const candidates = table.headers
      .map((h, i) => ({ h, i }))
      .filter(({ h, i }) => !used.has(i) && HEADERS[role].test(h));
    // "Area" rather than "% Area", and a plain retention time rather than "RT ratio" or "RT window".
    const pick =
      candidates.find(({ h }) => !/%|percent|ratio|window|start|end|relative|rrt/i.test(h)) ??
      candidates[0];
    if (pick) {
      mapping[role] = pick.i;
      used.add(pick.i);
    }
  }
  if (mapping.tR === null) {
    const numeric = table.headers.map(
      (_, i) =>
        table.rows.length > 0 && table.rows.every((r) => !Number.isNaN(parseNumber(r[i] ?? ''))),
    );
    const text = numeric.findIndex((n) => !n);
    if (mapping.name === null && text >= 0) mapping.name = text;
    // Without headers: a leading 1, 2, 3... column is a peak number, not a time.
    const counts = (i: number) =>
      table.rows.length > 1 && table.rows.every((r, n) => parseNumber(r[i] ?? '') === n + 1);
    const columns = numeric.flatMap((n, i) => (n && i !== mapping.name && !counts(i) ? [i] : []));
    mapping.tR = columns[0] ?? null;
    mapping.area ??= columns[1] ?? null;
    mapping.width ??= columns[2] ?? null;
  }
  return mapping;
}

const inSeconds = (header: string): boolean =>
  /[([]\s*(s|sec|seconds)\s*[)\]]|\bsec(onds)?\b/i.test(header);

export interface ReadPeaks {
  peaks: Peak[];
  /** Rows left out because they had no usable retention time. */
  skipped: number;
}

export function readPeaks(table: RawTable, mapping: Mapping): ReadPeaks {
  const at = (row: string[], role: Role): string =>
    mapping[role] === null ? '' : (row[mapping[role]] ?? '');
  const scale = (role: Role) =>
    mapping[role] !== null && inSeconds(table.headers[mapping[role]] ?? '') ? 1 / 60 : 1;
  const peaks: Peak[] = [];
  let skipped = 0;
  for (const row of table.rows) {
    const tR = parseNumber(at(row, 'tR')) * scale('tR');
    if (!(tR > 0)) {
      skipped++;
      continue;
    }
    const peak: Peak = { name: at(row, 'name') || `Peak ${peaks.length + 1}`, tR };
    const area = parseNumber(at(row, 'area'));
    const width = parseNumber(at(row, 'width')) * scale('width');
    if (area > 0) peak.area = area;
    if (width > 0) peak.width = width;
    peaks.push(peak);
  }
  return { peaks, skipped };
}
