import type { StyleSpecification } from 'maplibre-gl';
import { afterEach, expect, it, vi } from 'vitest';
import { labelOf, PLACE_LAYERS, placeData, withPlaces } from './place-layer';
import { withRoute } from './style';
import { loadPlaces } from './use-places';

afterEach(() => vi.unstubAllGlobals());
const style: StyleSpecification = { version: 8, sources: {}, layers: [
  { id: 'land', type: 'background' }, { id: 'poi_r7', type: 'symbol', source: 's', filter: ['>=', ['get', 'rank'], 7] }, { id: 'road-name', type: 'symbol', source: 's' },
] };

it('puts places under the road names, and important ones on top of the others', () => {
  const { layers } = withPlaces(style, 'clear');
  expect(layers.map((l) => l.id)).toEqual(['land', ...PLACE_LAYERS, 'poi_r7', 'road-name']);
  // ร้านจากแผนที่เดิมเหลือเฉพาะนอกกรอบของเรา
  expect(layers[4]).toMatchObject({ filter: ['all', ['>=', ['get', 'rank'], 7], ['!', ['within', { type: 'Polygon' }]]] });
});
it('keeps places faint and under the route on the round map', () => {
  const quiet = { ...style, layers: style.layers.filter((l) => l.id !== 'poi_r7') };
  const { layers } = withPlaces(withRoute(quiet), 'faint');
  expect(layers.map((l) => l.id)).toEqual(['land', ...PLACE_LAYERS, 'route-edge', 'route-line', 'route-arrows', 'road-name']);
  expect((layers[1]!.paint as Record<string, number>)['icon-opacity']).toBeLessThan(1);
});
it('breaks a long Thai name between words and cuts what is left', () => {
  expect(labelOf('ร้าน ณ กานดา')).toBe('ร้าน ณ กานดา');
  const label = labelOf('โรงพยาบาลส่งเสริมสุขภาพตำบลเฉลิมพระเกียรติตำบลพะตง');
  expect(label.split('\n')).toHaveLength(2);
  expect(label).toMatch(/^โรงพยาบาล.*…$/s);
  expect(placeData([{ id: 'a', name: 'สากแม่สวย', kind: 'food', rank: 2, lat: 6.6, lng: 100.4 }]).features[0]).toMatchObject({ properties: { id: 'a', kind: 'food', rank: 2 }, geometry: { coordinates: [100.4, 6.6] } });
});
it('still shows the starting places when the owner\'s changes cannot be read', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline'); }));
  const { base, edits } = await loadPlaces();
  expect(base.length).toBeGreaterThan(1000);
  expect(edits).toBeNull();
  vi.stubGlobal('fetch', vi.fn(async () => Response.json([{ id: 'own', name: 'แทมมี่', kind: 'shop', lat: 6.6, lng: 100.4, hidden: false }])));
  expect((await loadPlaces()).edits).toHaveLength(1);
});
