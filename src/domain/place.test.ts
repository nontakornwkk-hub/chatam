import { expect, it } from 'vitest';
import rows from '../map/places.json';
import { findPlaces, mergePlaces, type Place, placeCall, type PlaceEdit, type PlaceRow, PLACES_AREA, readPlaces } from './place';

const place = (id: string, name: string, over: Partial<Place> = {}): Place => ({ id, name, kind: 'food', rank: 3, lat: 6.6, lng: 100.4, ...over });
const edit = (id: string, name: string, over: Partial<PlaceEdit> = {}): PlaceEdit => ({ id, name, kind: 'shop', lat: 6.7, lng: 100.5, hidden: false, ...over });

it('puts the owner\'s changes over the starting list', () => {
  const base = [place('a', 'ร้านเดิม', { rank: 1 }), place('b', 'ร้านปิดแล้ว'), place('c', 'ร้านอื่น')];
  expect(mergePlaces(base, [edit('a', 'ร้านใหม่'), edit('b', 'ร้านปิดแล้ว', { hidden: true }), edit('own', 'แทมมี่')])).toEqual([
    { id: 'own', name: 'แทมมี่', kind: 'shop', rank: 1, lat: 6.7, lng: 100.5 }, { id: 'a', name: 'ร้านใหม่', kind: 'shop', rank: 1, lat: 6.7, lng: 100.5 }, base[2],
  ]);
});
it('keeps a change whose place is gone from a newer starting list', () => {
  expect(mergePlaces([], [edit('gone', 'ร้านที่แก้ไว้'), edit('gone-2', 'ซ่อนไว้', { hidden: true })]).map((p) => p.name)).toEqual(['ร้านที่แก้ไว้']);
});
it('finds places by name without caring about case or spaces', () => {
  const all = [place('1', 'ร้าน Hoco Cafe'), place('2', 'hoco'), place('3', 'ครัวคุณกวาง')];
  expect(findPlaces(all, 'HOCO', 9).map((p) => p.id)).toEqual(['2', '1']);
  expect(findPlaces(all, 'คุณ กวาง', 9).map((p) => p.id)).toEqual(['3']);
  expect(findPlaces(all, 'hoco', 1)).toHaveLength(1);
  expect(findPlaces(all, '  ', 9)).toEqual([]);
});
it('drops a change that puts everything back as it was', () => {
  const base = place('a', 'ร้านเดิม');
  const same = { id: 'a', name: 'ร้านเดิม', kind: 'food' as const, lat: 6.6, lng: 100.4, hidden: false };
  expect(placeCall(base, same)).toEqual(['remove_place', { id: 'a' }]);
  for (const next of [{ ...same, hidden: true }, { ...same, name: 'ใหม่' }, { ...same, lat: 6.61 }]) expect(placeCall(base, next)).toEqual(['save_place', next]);
  expect(placeCall(undefined, same)).toEqual(['save_place', same]);
});
it('ships a clean list of places in Sadao', () => {
  const all = readPlaces(rows as PlaceRow[]);
  expect(all.length).toBeGreaterThan(1000);
  expect(new Set(all.map((p) => p.id)).size).toBe(all.length);
  for (const p of all) {
    expect(p.name.trim(), p.id).toBe(p.name);
    expect(p.name, p.id).not.toBe('');
    expect(p.name, p.id).not.toMatch(/\d{9}/); // เบอร์โทรของคนขายไม่ใช่ชื่อสถานที่
    expect(p.kind, p.name).toBeDefined();
    expect([1, 2, 3], p.name).toContain(p.rank);
    expect(p.lat > PLACES_AREA.south && p.lat < PLACES_AREA.north && p.lng > PLACES_AREA.west && p.lng < PLACES_AREA.east, p.name).toBe(true);
  }
});
