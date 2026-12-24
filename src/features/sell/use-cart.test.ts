import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../local/db';
import { defaultSelection, makeLine, toggleOption } from '../../domain/options';
import { testCatalog } from './test-catalog';
import { useCart } from './use-cart';

beforeEach(() => Promise.all(db.tables.map((t) => t.clear())));

const setup = () => renderHook(({ catalog }) => useCart(catalog), { initialProps: { catalog: testCatalog() } });
const thai = (options = ['s100']) => makeLine(testCatalog(), 'thai', options, 1, '');

describe('choosing options', () => {
  const c = testCatalog();
  const [sweet, top] = c.optionGroups;
  it('starts required groups on their default', () => expect(defaultSelection(c, c.products[0]!)).toEqual(['s100']));
  it('does not preselect a sold-out default', () => {
    c.options[1]!.soldOut = true;
    expect(defaultSelection(c, c.products[0]!)).toEqual([]);
    c.options[1]!.soldOut = false;
  });
  it('swaps a single choice and never empties a required group', () => {
    expect(toggleOption(c, sweet!, ['s100', 'pearl'], 's50')).toEqual(['pearl', 's50']);
    expect(toggleOption(c, sweet!, ['s50'], 's50')).toEqual(['s50']);
  });
  it('stops at the maximum', () => {
    expect(toggleOption(c, top!, ['pearl', 'jelly'], 'cream')).toEqual(['pearl', 'jelly']);
    expect(toggleOption(c, top!, ['pearl', 'jelly'], 'pearl')).toEqual(['jelly']);
  });
  it('ignores sold-out options', () => expect(toggleOption(c, top!, [], 'pudding')).toEqual([]));
});

describe('cart', () => {
  it('joins identical drinks and keeps different ones apart', () => {
    const { result } = setup();
    act(() => { result.current.add(thai()); result.current.add(thai()); result.current.add(thai(['s50'])); });
    expect(result.current.lines.map((l) => l.qty)).toEqual([2, 1]);
    act(() => result.current.setQty(result.current.lines[1]!.id, 0));
    expect(result.current.lines).toHaveLength(1);
  });
  it('holds and resumes a bill, parking the current one', async () => {
    const { result } = setup();
    act(() => { result.current.add(thai()); result.current.setNote('โต๊ะริม'); });
    await act(() => result.current.hold());
    expect(result.current.lines).toEqual([]);
    const [held] = await db.heldBills.toArray();
    act(() => result.current.add(thai(['s50'])));
    await act(() => result.current.resume(held!.id));
    expect(result.current).toMatchObject({ note: 'โต๊ะริม', lines: [{ options: [{ name: 'หวาน 100%' }] }] });
    const rest = await db.heldBills.toArray();
    expect(rest.map((b) => b.lines[0]!.options[0]!.name)).toEqual(['หวาน 50%']);
  });
  it('asks about a price that changed, and keeps or applies it', () => {
    const { result, rerender } = setup();
    act(() => { result.current.add(thai(['s100', 'pearl'])); });
    expect(result.current.issues).toEqual([]);
    const dearer = testCatalog();
    dearer.products[0]!.price = 5000; dearer.options[2]!.priceDelta = 1500;
    rerender({ catalog: dearer });
    const id = result.current.lines[0]!.id;
    expect(result.current.issues).toEqual([{ lineId: id, kind: 'price_changed', oldPrice: 5500, newPrice: 6500 }]);
    act(() => result.current.resolve(id, 'keep'));
    expect(result.current.issues).toEqual([]);
    expect(result.current.lines[0]).toMatchObject({ unitPrice: 4500 });
    const again = testCatalog(); again.products[0]!.price = 7000;
    rerender({ catalog: again });
    expect(result.current.issues).toHaveLength(1);
    act(() => result.current.resolve(id, 'new_price'));
    expect(result.current.issues).toEqual([]);
    expect(result.current.lines[0]).toMatchObject({ unitPrice: 7000, options: [{ priceDelta: 0 }, { priceDelta: 1000 }] });
  });
  it('asks about drinks and options that sold out', () => {
    const { result, rerender } = setup();
    act(() => { result.current.add(thai(['s100', 'pearl'])); });
    const id = result.current.lines[0]!.id;
    const soldOut = testCatalog(); soldOut.options[2]!.soldOut = true;
    rerender({ catalog: soldOut });
    expect(result.current.issues).toEqual([{ lineId: id, kind: 'sold_out' }]);
    act(() => result.current.resolve(id, 'keep'));
    expect(result.current.issues).toEqual([]);
  });
  it('tells about a new price as well when the drink also sold out', () => {
    const { result, rerender } = setup();
    act(() => { result.current.add(thai()); });
    const id = result.current.lines[0]!.id;
    const both = testCatalog(); both.products[0]!.soldOut = true; both.products[0]!.price = 5000;
    rerender({ catalog: both });
    expect(result.current.issues).toEqual([{ lineId: id, kind: 'sold_out' }]);
    act(() => result.current.resolve(id, 'keep'));
    expect(result.current.issues).toEqual([{ lineId: id, kind: 'price_changed', oldPrice: 4500, newPrice: 5000 }]);
    act(() => result.current.resolve(id, 'new_price'));
    expect(result.current.issues).toEqual([]);
    expect(result.current.lines[0]).toMatchObject({ unitPrice: 5000 });
  });
  it('asks again when something else in the same drink sells out', () => {
    const { result, rerender } = setup();
    act(() => { result.current.add(thai(['s100', 'pearl'])); });
    const one = testCatalog(); one.options[2]!.soldOut = true;
    rerender({ catalog: one });
    act(() => result.current.resolve(result.current.lines[0]!.id, 'keep'));
    const two = testCatalog(); two.options[2]!.soldOut = true; two.products[0]!.soldOut = true;
    rerender({ catalog: two });
    expect(result.current.issues).toHaveLength(1);
  });
  it('asks when the drink itself left the menu', () => {
    const { result, rerender } = setup();
    act(() => { result.current.add(thai()); });
    const gone = testCatalog(); gone.products = [];
    rerender({ catalog: gone });
    expect(result.current.issues).toEqual([{ lineId: result.current.lines[0]!.id, kind: 'sold_out' }]);
  });
});
