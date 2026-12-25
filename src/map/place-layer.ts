import type { ExpressionSpecification, FilterSpecification, StyleSpecification, SymbolLayerSpecification } from 'maplibre-gl';
import { type Place, PLACE_KINDS, type PlaceKind, PLACES_AREA } from '../domain/place';
import { PLACE_LOOK } from './place-look';

export const PLACES = 'places';
export const PLACE_LAYERS = ['places-3', 'places-2', 'places-1'];
/** clear ใช้ตอนหาบ้าน faint ใช้ใต้เส้นทาง */
export type PlaceLook = 'clear' | 'faint';
/** ซูมที่เริ่มเห็น ของสำคัญเห็นก่อน */
const FROM = { clear: { 1: 12, 2: 14.5, 3: 15.5 }, faint: { 1: 13, 2: 15, 3: 16 } };
const image = (kind: PlaceKind) => `place-${kind}`;
const { south, west, north, east } = PLACES_AREA;
const area = { type: 'Polygon' as const, coordinates: [[[west, south], [east, south], [east, north], [west, north], [west, south]]] };

/** ชั้นสถานที่ว่างไว้ก่อน ใส่ข้อมูลทีหลัง อยู่ใต้เส้นทางและชื่อถนน ในกรอบของเราซ่อนร้านจากแผนที่เดิมเพื่อไม่ให้ขึ้นซ้ำ */
export function withPlaces(style: StyleSpecification, look: PlaceLook): StyleSpecification {
  const color = ['match', ['get', 'kind'], ...PLACE_KINDS.flatMap((k) => [k, PLACE_LOOK[k].color]), '#444'] as unknown as ExpressionSpecification;
  const layer = (rank: 1 | 2 | 3): SymbolLayerSpecification => ({
    id: `places-${rank}`, type: 'symbol', source: PLACES, minzoom: FROM[look][rank], filter: ['==', ['get', 'rank'], rank],
    layout: {
      'icon-image': ['concat', 'place-', ['get', 'kind']], 'icon-size': look === 'faint' ? 0.75 : 1, 'icon-padding': 1,
      'text-field': ['get', 'label'], 'text-font': ['Noto Sans Regular'], 'text-size': look === 'faint' ? 11 : 12.5, 'text-optional': true,
      'text-variable-anchor': ['left', 'right', 'top', 'bottom'], 'text-radial-offset': 1.15, 'text-justify': 'auto', 'text-max-width': 30,
    },
    paint: { 'text-color': color, 'text-halo-color': '#fff', 'text-halo-width': 1.5, 'icon-opacity': look === 'faint' ? 0.55 : 1, 'text-opacity': look === 'faint' ? 0.7 : 1 },
  });
  const layers = style.layers.map((l) => (/^poi_r/.test(l.id) && l.type === 'symbol' ? { ...l, filter: ['all', l.filter ?? true, ['!', ['within', area]]] as FilterSpecification } : l));
  const found = layers.findIndex((l) => /^(poi_r|route-edge$)/.test(l.id));
  const at = found < 0 ? layers.length : found;
  return {
    ...style,
    sources: { ...style.sources, [PLACES]: { type: 'geojson', data: placeData([]), attribution: '<a href="https://docs.overturemaps.org/attribution/" target="_blank" rel="noreferrer">Overture Maps</a>' } },
    layers: [...layers.slice(0, at), layer(3), layer(2), layer(1), ...layers.slice(at)],
  };
}

const LINE = 18;
const words = new Intl.Segmenter('th', { granularity: 'word' });
/** ชื่อยาวแบ่งสองบรรทัดตรงคำ ไทยไม่มีเว้นวรรคให้แผนที่ตัดเอง */
export function labelOf(name: string): string {
  const lines = [''];
  for (const { segment } of words.segment(name)) {
    const now = lines.at(-1)!;
    if (now && now.length + segment.trimEnd().length > LINE) {
      if (lines.length === 2) return `${lines.map((l) => l.trim()).join('\n')}…`;
      lines.push(segment.trimStart());
    } else lines[lines.length - 1] = now + segment;
  }
  return lines.map((l) => l.trim()).join('\n');
}

export function placeData(places: Place[]) {
  return {
    type: 'FeatureCollection' as const,
    features: places.map((p) => ({ type: 'Feature' as const, properties: { id: p.id, kind: p.kind, rank: p.rank, label: labelOf(p.name) }, geometry: { type: 'Point' as const, coordinates: [p.lng, p.lat] } })),
  };
}

/** วงกลมสีขอบขาว รูปขาวข้างใน วาดสองเท่าให้คมบนมือถือ */
export function placeImages(): [string, ImageData][] {
  return PLACE_KINDS.map((kind) => {
    const c = Object.assign(document.createElement('canvas'), { width: 52, height: 52 }).getContext('2d')!;
    c.arc(26, 26, 24, 0, Math.PI * 2);
    Object.assign(c, { fillStyle: PLACE_LOOK[kind].color, strokeStyle: '#fff', lineWidth: 4 });
    c.fill();
    c.stroke();
    c.translate(11, 11);
    c.scale(1.25, 1.25);
    Object.assign(c, { lineWidth: 2.2, lineCap: 'round', lineJoin: 'round' });
    c.stroke(new Path2D(PLACE_LOOK[kind].path));
    return [image(kind), c.getImageData(0, 0, 52, 52)];
  });
}
