import { expect, it } from 'vitest';
import type { Product } from './api';
import { suggestFor } from './suggest';

const product = (id: string, categoryId: string, over: Partial<Product> = {}) => ({ id, categoryId, name: id, price: 1000, soldOut: false, imageId: null, sort: 0, optionGroupIds: [], ...over }) as Product;
const menu = {
  categories: [{ id: 'tea', name: 'ชา', sort: 0 }, { id: 'fry', name: 'ของทอด', sort: 1 }],
  products: [product('thai', 'tea'), product('green', 'tea'), product('gone', 'tea', { soldOut: true }), product('fries', 'fry'), product('balls', 'fry')],
  bestSellers: ['balls', 'green', 'gone'],
};
const ids = (...cart: string[]) => suggestFor(menu, cart).map((p) => p.id);

it('offers drinks with food and food with drinks, best sellers first', () => {
  expect(ids('fries')).toEqual(['green', 'thai']);
  expect(ids('thai')).toEqual(['balls', 'fries']);
});
it('offers whatever is left when both kinds are in, and never what is there or sold out', () => {
  expect(ids('fries', 'thai')).toEqual(['balls', 'green']);
  expect(ids()).toEqual(['balls', 'green', 'thai', 'fries']);
});
it('falls back to the same kind when the shop sells only one', () => {
  expect(suggestFor({ ...menu, products: menu.products.filter((p) => p.categoryId === 'fry') }, ['fries']).map((p) => p.id)).toEqual(['balls']);
});
