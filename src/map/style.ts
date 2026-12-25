import type { ExpressionSpecification, StyleSpecification, SymbolLayerSpecification } from 'maplibre-gl';
import { type PlaceLook, withPlaces } from './place-layer';

/** แผนที่ฟรีจาก OpenStreetMap ไม่ต้องมีคีย์หรือบัตร */
const STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';
export const ROUTE = 'route';
const THAI_NAME = ['coalesce', ['get', 'name:th'], ['get', 'name']];

/** ต้นฉบับขึ้นชื่ออังกฤษก่อน เปลี่ยนเป็นชื่อไทย ป้ายเลขถนนคงเดิม */
export function thaiLabels(style: StyleSpecification): StyleSpecification {
  return { ...style, layers: style.layers.map((l) => l.type === 'symbol' && JSON.stringify(l.layout?.['text-field'] ?? '').includes('name')
    ? { ...l, layout: { ...l.layout, 'text-field': THAI_NAME } } as typeof l : l) };
}

const BRAND = '#f28a3c';
export const ROUTE_ARROW = 'route-arrow';
/** เส้นหนาขึ้นเมื่อซูมใกล้ */
const wide = (far: number, near: number): ExpressionSpecification => ['interpolate', ['linear'], ['zoom'], 13, far, 17, near];
const arrows: SymbolLayerSpecification = {
  id: 'route-arrows', type: 'symbol', source: ROUTE, minzoom: 14,
  layout: { 'symbol-placement': 'line', 'symbol-spacing': 90, 'icon-image': ROUTE_ARROW, 'icon-size': wide(0.5, 1), 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'icon-rotation-alignment': 'map' },
};

const PAPER = '#f3f2ee';
/** สีของแต่ละชั้น พื้นอ่อน ถนนขาว สวนเขียวจาง ให้เส้นทางเด่นที่สุด */
function paleColor(id: string): string | null {
  if (id === 'background' || id === 'landuse_residential') return PAPER;
  if (/^(park|landcover_(wood|grass)|landuse_(pitch|track|cemetery))$/.test(id)) return '#dfe8d3';
  if (id === 'park_outline') return '#d6e1c8';
  if (/^landuse_(hospital|school)$/.test(id)) return '#eceae4';
  if (/^water/.test(id)) return '#cbdfeb';
  if (id === 'building') return '#e8e5df';
  if (/rail/.test(id)) return '#d5d1ca';
  if (/^(road|bridge|tunnel)_/.test(id)) return /casing/.test(id) ? '#dcd8d0' : '#fff';
  return null;
}
/** quiet ซ่อนร้านและสถานที่ ใช้ตอนดูเส้นทาง ส่วนตอนปักหมุดต้องเห็นเพื่อหาบ้าน */
export function pale(style: StyleSpecification, quiet: boolean): StyleSpecification {
  return { ...style, layers: style.layers.filter((l) => l.type !== 'fill-extrusion' && !(quiet && /^poi_r/.test(l.id))).map((l) => {
    const color = paleColor(l.id);
    if (l.type === 'background' && color) return { ...l, paint: { ...l.paint, 'background-color': color } };
    if (l.type === 'line' && color) return { ...l, paint: { ...l.paint, 'line-color': color } };
    if (l.type === 'fill' && color) {
      if (l.id !== 'building') return { ...l, paint: { ...l.paint, 'fill-color': color } };
      const flat = { ...l, paint: { ...l.paint, 'fill-color': color, 'fill-outline-color': '#dedad2' } };
      delete flat.maxzoom; // ตึกแบนใช้แทนตึกสามมิติที่ตัดออก
      return flat;
    }
    return l;
  }) };
}

/** ชั้นเส้นทางว่างไว้ก่อน อยู่เหนือถนนกับตึก แต่ใต้ชื่อถนนเพื่อให้ยังอ่านชื่อได้ */
export function withRoute(style: StyleSpecification): StyleSpecification {
  const line = (id: string, color: string | ExpressionSpecification, width: ExpressionSpecification) => ({
    id, type: 'line' as const, source: ROUTE, layout: { 'line-cap': 'round' as const, 'line-join': 'round' as const }, paint: { 'line-color': color, 'line-width': width },
  });
  const at = style.layers.findLastIndex((l) => l.type !== 'symbol') + 1;
  return {
    ...style, sources: { ...style.sources, [ROUTE]: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } } },
    layers: [...style.layers.slice(0, at), line('route-edge', '#fff', wide(9, 20)), line('route-line', ['coalesce', ['get', 'color'], BRAND], wide(5, 13)), arrows, ...style.layers.slice(at)],
  };
}

export async function loadStyle(quiet: boolean, places?: PlaceLook): Promise<StyleSpecification> {
  const res = await fetch(STYLE_URL);
  if (!res.ok) throw new Error('MAPS');
  const style = withRoute(pale(thaiLabels((await res.json()) as StyleSpecification), quiet));
  return places ? withPlaces(style, places) : style;
}
