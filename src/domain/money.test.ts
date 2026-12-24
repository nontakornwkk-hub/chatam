import { expect, it } from 'vitest';
import { parseBaht } from './money';

it('reads typed baht amounts exactly', () => {
  expect(['45', '45.5', '1,200.25', ' 0 ', '19.99'].map(parseBaht)).toEqual([4500, 4550, 120025, 0, 1999]);
  expect(['', 'abc', '-5', '1.234', '1e3', '.'].map(parseBaht)).toEqual([null, null, null, null, null, null]);
});
