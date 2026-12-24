import type { ExpressionSpecification, StyleSpecification } from 'maplibre-gl';

/** แผนที่ฟรีจาก OpenStreetMap ไม่ต้องมีคีย์หรือบัตร */
const STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';
export const ROUTE = 'route';
const THAI_NAME = ['coalesce', ['get', 'name:th'], ['get', 'name']];

/** ต้นฉบับขึ้นชื่ออังกฤษก่อน เปลี่ยนเป็นชื่อไทย ป้ายเลขถนนคงเดิม */
export function thaiLabels(style: StyleSpecification): StyleSpecification {
  return { ...style, layers: style.layers.map((l) => l.type === 'symbol' && JSON.stringify(l.layout?.['text-field'] ?? '').includes('name')
    ? { ...l, layout: { ...l.layout, 'text-field': THAI_NAME } } as typeof l : l) };
}

/** ชั้นเส้นทางว่างไว้ก่อน อยู่เหนือตึกแต่ใต้ชื่อถนนเพื่อให้ยังอ่านชื่อได้ */
export function withRoute(style: StyleSpecification): StyleSpecification {
  const line = (id: string, color: string | ExpressionSpecification, width: number) => ({
    id, type: 'line' as const, source: ROUTE, layout: { 'line-cap': 'round' as const, 'line-join': 'round' as const }, paint: { 'line-color': color, 'line-width': width },
  });
  const tall = style.layers.findLastIndex((l) => l.type === 'fill-extrusion');
  const label = style.layers.findIndex((l, i) => i > tall && l.type === 'symbol');
  const at = label < 0 ? style.layers.length : label;
  return {
    ...style, sources: { ...style.sources, [ROUTE]: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } } },
    layers: [...style.layers.slice(0, at), line('route-edge', '#fff', 10), line('route-line', ['coalesce', ['get', 'color'], '#111'], 5), ...style.layers.slice(at)],
  };
}

export async function loadStyle(): Promise<StyleSpecification> {
  const res = await fetch(STYLE_URL);
  if (!res.ok) throw new Error('MAPS');
  return withRoute(thaiLabels((await res.json()) as StyleSpecification));
}
