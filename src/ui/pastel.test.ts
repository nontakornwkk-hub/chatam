import { expect, it } from 'vitest';
import { isDrink, pastelOf } from './pastel';

it('gives a menu the same colour every time', () => {
  expect(pastelOf('thai-tea')).toBe(pastelOf('thai-tea'));
  expect(pastelOf('thai-tea')).toMatch(/^#[0-9A-F]{6}$/);
  expect(new Set(['a', 'b', 'c', 'd'].map(pastelOf)).size).toBeGreaterThan(1);
});
it.each([['กาแฟ', true], ['เครื่องดื่ม', true], ['นม', true], ['ของทานเล่น', false], ['ขนมปัง', false], [undefined, false]])('draws %s as a drink: %s', (name, drink) => {
  expect(isDrink(name)).toBe(drink);
});
