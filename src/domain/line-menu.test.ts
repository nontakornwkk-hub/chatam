import { expect, it } from 'vitest';
import { MENU_SIZE, menuTiles } from './line-menu';

it('covers the whole picture without gaps, with or without points', () => {
  for (const points of [true, false]) {
    const tiles = menuTiles(points);
    expect(tiles.map((t) => t.key)).toEqual(points ? ['order', 'orders', 'points'] : ['order', 'orders']);
    expect(tiles.reduce((x, t) => { expect(t.x).toBe(x); expect(Number.isInteger(t.x + t.width)).toBe(true); return x + t.width; }, 0)).toBe(MENU_SIZE.width);
    expect(tiles.every((t) => t.label.length <= 20)).toBe(true);
  }
});
