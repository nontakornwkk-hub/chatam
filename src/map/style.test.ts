import { expect, it } from 'vitest';
import { thaiLabels, withRoute } from './style';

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
it('draws the route over tall buildings but under the names', () => {
  const { layers } = withRoute({ version: 8, sources: {}, layers: [
    { id: 'arrow', type: 'symbol', source: 's' }, { id: 'tower', type: 'fill-extrusion', source: 's' }, { id: 'name', type: 'symbol', source: 's' },
  ] });
  expect(layers.map((l) => l.id)).toEqual(['arrow', 'tower', 'route-edge', 'route-line', 'name']);
});
