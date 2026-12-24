import { expect, it } from 'vitest';
import { pale, thaiLabels, withRoute } from './style';

it('shows Thai place names and leaves road numbers alone', () => {
  const road = { id: 'ref', type: 'symbol' as const, source: 's', layout: { 'text-field': ['to-string', ['get', 'ref']] as never } };
  const { layers } = thaiLabels({ version: 8, sources: {}, layers: [
    { id: 'land', type: 'background' },
    { id: 'place', type: 'symbol', source: 's', layout: { 'text-field': ['get', 'name_en'], 'text-size': 12 } },
    road,
  ] });
  expect(layers[0]).toEqual({ id: 'land', type: 'background' });
  expect(layers[1]).toMatchObject({ layout: { 'text-field': ['coalesce', ['get', 'name:th'], ['get', 'name']], 'text-size': 12 } });
  expect(layers[2]).toEqual(road);
});
it('draws the route over roads and buildings but under the names', () => {
  const { layers } = withRoute({ version: 8, sources: {}, layers: [
    { id: 'arrow', type: 'symbol', source: 's' }, { id: 'tower', type: 'fill-extrusion', source: 's' }, { id: 'name', type: 'symbol', source: 's' },
  ] });
  expect(layers.map((l) => l.id)).toEqual(['arrow', 'tower', 'route-edge', 'route-line', 'route-arrows', 'name']);
});
it('keeps the map pale, and hides places only while following a route', () => {
  const style = { version: 8 as const, sources: {}, layers: [
    { id: 'road_motorway', type: 'line' as const, source: 's', paint: { 'line-color': '#fc8', 'line-width': 3 } },
    { id: 'building', type: 'fill' as const, source: 's', maxzoom: 14 }, { id: 'building-3d', type: 'fill-extrusion' as const, source: 's' },
    { id: 'poi_r1', type: 'symbol' as const, source: 's' },
  ] };
  const { layers } = pale(style, false);
  expect(layers.map((l) => l.id)).toEqual(['road_motorway', 'building', 'poi_r1']);
  expect(layers[0]).toMatchObject({ paint: { 'line-color': '#fff', 'line-width': 3 } });
  expect(layers[1]).not.toHaveProperty('maxzoom');
  expect(pale(style, true).layers.map((l) => l.id)).toEqual(['road_motorway', 'building']);
});
