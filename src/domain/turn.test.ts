import { expect, it } from 'vitest';
import type { Path } from './route';
import { headingOf, type Turn, turnDistance, turnKind, turnsAhead, turnText } from './turn';

// ตะวันออกราว 1,081 เมตร เหนือราว 1,113 เมตร แล้วตะวันตก
const PATH: Path = [[100.5, 13.75], [100.51, 13.75], [100.51, 13.76], [100.5, 13.76]];
const turns: Turn[] = [{ at: 1, kind: 'left', street: 'ถนนพระราม 1' }, { at: 2, kind: 'left', street: '' }];

it('says the next two turns and how far they are', () => {
  const [a, b] = turnsAhead({ path: PATH, turns });
  expect(a!.meters).toBeCloseTo(1081, -1);
  expect(a!.spot).toEqual({ lat: 13.75, lng: 100.51 });
  expect(b!.meters).toBeCloseTo(2194, -1);
  expect([turnText(a!), turnText(b!)]).toEqual(['เลี้ยวซ้าย เข้า ถนนพระราม 1', 'เลี้ยวซ้าย']);
  expect(turnsAhead({ path: PATH.slice(0, 2), turns: [{ at: 9, kind: 'left', street: '' }] })).toEqual([]);
  expect(turnsAhead({ path: PATH })).toEqual([]);
});
it('knows which steps are turns', () =>
  expect(['Left', 'SharpRight', 'TurnAroundRight', 'Straight', 'DestinationReached'].map(turnKind)).toEqual(['left', 'right', 'uturn', null, null]));
it('writes distances to a turn', () =>
  expect([12, 124, 1240].map(turnDistance)).toEqual(['ตอนนี้', 'อีก 120 เมตร', 'อีก 1.2 กม.']));
it('points the way the road goes', () => {
  expect(headingOf(PATH)).toBeCloseTo(90, 0);
  expect(headingOf(PATH.slice(1))).toBeCloseTo(0, 0);
  expect(headingOf(PATH.slice(2))).toBeCloseTo(270, 0);
  expect(headingOf([])).toBeNull();
  expect(headingOf([[100.5, 13.75], [100.5, 13.75]])).toBeNull();
});
