import type { StyleSpecification } from 'maplibre-gl';

/** แผนที่ฟรีจาก OpenStreetMap ไม่ต้องมีคีย์หรือบัตร */
const STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';
const THAI_NAME = ['coalesce', ['get', 'name:th'], ['get', 'name']];

/** ต้นฉบับขึ้นชื่ออังกฤษก่อน เปลี่ยนเป็นชื่อไทย ป้ายเลขถนนคงเดิม */
export function thaiLabels(style: StyleSpecification): StyleSpecification {
  return { ...style, layers: style.layers.map((l) => l.type === 'symbol' && JSON.stringify(l.layout?.['text-field'] ?? '').includes('name')
    ? { ...l, layout: { ...l.layout, 'text-field': THAI_NAME } } as typeof l : l) };
}

export async function loadStyle(): Promise<StyleSpecification> {
  const res = await fetch(STYLE_URL);
  if (!res.ok) throw new Error('MAPS');
  return thaiLabels((await res.json()) as StyleSpecification);
}
