import { expect, test } from 'vitest';
import { assign, orderChanges, proposeMatches } from '../../src/engine/match';

const p = (name: string, tR: number, area?: number) =>
  area === undefined ? { name, tR } : { name, tR, area };

test('same names match whatever the order', () => {
  const runs = [
    [p('A', 1), p('B', 2), p('C', 3)],
    [p('b', 4), p('A ', 5), p('C', 9)],
  ];
  const rows = proposeMatches(runs);
  expect(rows.map((r) => r.peaks)).toEqual([
    [0, 1],
    [1, 0],
    [2, 2],
  ]);
  expect(orderChanges(rows, runs)).toEqual([[0, 1]]);
});

test('unnamed peaks match by area share, even when two swap places', () => {
  const runs = [
    [p('Peak 1', 2, 10), p('Peak 2', 4, 100), p('Peak 3', 4.4, 25), p('Peak 4', 6, 50)],
    [p('Peak 1', 4, 21), p('Peak 2', 8, 49), p('Peak 3', 9, 205), p('Peak 4', 13, 98)],
  ];
  expect(proposeMatches(runs).map((r) => r.peaks)).toEqual([
    [0, 0],
    [1, 2],
    [2, 1],
    [3, 3],
  ]);
});

test('unnamed peaks without areas match by order', () => {
  const runs = [
    [p('1', 2), p('2', 4)],
    [p('1', 5), p('2', 8)],
  ];
  expect(proposeMatches(runs).map((r) => r.peaks)).toEqual([
    [0, 0],
    [1, 1],
  ]);
});

test('differently named peaks are never paired; an extra peak gets its own row', () => {
  const runs = [[p('A', 1), p('B', 2)], [p('A', 1), p('X', 2)], [p('X', 3)]];
  expect(proposeMatches(runs)).toEqual([
    { name: 'A', peaks: [0, 0, null] },
    { name: 'B', peaks: [1, null, null] },
    { name: 'X', peaks: [null, 1, 0] },
  ]);
});

test('assignment finds the cheapest total for non-square tables', () => {
  expect(
    assign([
      [4, 1, 3],
      [2, 0, 5],
    ]),
  ).toEqual([1, 0]);
  expect(assign([[1], [0]])).toEqual([null, 0]);
  expect(assign([])).toEqual([]);
});
