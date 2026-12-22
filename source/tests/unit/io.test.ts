import { expect, test } from 'vitest';
import { toCsv } from '../../src/io/csv';
import { detectMapping, parseNumber, readPeaks, readTable } from '../../src/io/peakTable';

const read = (text: string) => {
  const table = readTable(text);
  return readPeaks(table, detectMapping(table));
};

test('numbers in both decimal conventions', () => {
  expect(['1.25', '1,25', '1,234.5', '1.234,5', '.5', '1e3', ' 7 '].map(parseNumber)).toEqual([
    1.25, 1.25, 1234.5, 1234.5, 0.5, 1000, 7,
  ]);
  expect(['', 'n.a.', '1.2.3', '-'].map(parseNumber)).toEqual([NaN, NaN, NaN, NaN]);
});

test('a tab-separated table copied from a data system', () => {
  expect(
    read(
      '\tPeak Name\tRT\tArea\t% Area\tHeight\n1\tCaffeine\t2.345\t120345\t45.2\t9000\n2\tToluene\t7.1\t99000\t54.8\t8000\n',
    ).peaks,
  ).toEqual([
    { name: 'Caffeine', tR: 2.345, area: 120345 },
    { name: 'Toluene', tR: 7.1, area: 99000 },
  ]);
});

test('sample lines above the header, semicolons and decimal commas', () => {
  const { peaks, skipped } = read(
    'Sample;Mix 1\nInjection;3\n\nNo.;Peak Name;Ret.Time;Area;Width (50%)\n;;min;mAU*min;min\n1;A;2,50;10,5;0,08\n2;B, second;3,75;20,1;0,09\n',
  );
  expect(peaks).toEqual([
    { name: 'A', tR: 2.5, area: 10.5, width: 0.08 },
    { name: 'B, second', tR: 3.75, area: 20.1, width: 0.09 },
  ]);
  expect(skipped).toBe(1); // the units row
});

test('quoted commas, and times in seconds', () => {
  expect(read('Name,Retention Time (sec),Area\n"1,2-diol",90,5\nB,120,6').peaks).toEqual([
    { name: '1,2-diol', tR: 1.5, area: 5 },
    { name: 'B', tR: 2, area: 6 },
  ]);
});

test('no header: names, then times; a counting column is not a time', () => {
  expect(read('A\t2.5\t100\nB\t3.5\t200').peaks).toEqual([
    { name: 'A', tR: 2.5, area: 100 },
    { name: 'B', tR: 3.5, area: 200 },
  ]);
  expect(read('1\t2.5\t100\n2\t3.5\t200').peaks.map((p) => p.tR)).toEqual([2.5, 3.5]);
});

test('empty input gives an empty table', () => {
  expect(read('  \n').peaks).toEqual([]);
});

test('CSV output quotes cells and defuses spreadsheet formulas', () => {
  expect(
    toCsv([
      ['a,b', 'say "x"', 1.5],
      ['=1+1', '-3', '-x'],
    ]),
  ).toBe('"a,b","say ""x""",1.5\r\n\'=1+1,-3,\'-x\r\n');
});
