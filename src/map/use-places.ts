import type { GeoJSONSource } from 'maplibre-gl';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { request } from '../backend';
import { mergePlaces, type Place, type PlaceEdit, type PlaceRow, readPlaces } from '../domain/place';
import { placeData, PLACES } from './place-layer';
import type { MapView } from './use-map';

/** ตั้งต้นมากับเว็บ edits เป็น null เมื่อดึงสิ่งที่เจ้าของแก้ไม่ได้ แผนที่ยังใช้ชุดตั้งต้นต่อได้ */
export async function loadPlaces(): Promise<{ base: Place[]; edits: PlaceEdit[] | null }> {
  const [file, edits] = await Promise.all([
    import('./places.json'),
    request('/api/shop/places', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }).catch(() => null) as Promise<PlaceEdit[] | null>,
  ]);
  return { base: readPlaces(file.default as PlaceRow[]), edits };
}

const NONE: Place[] = [];
export function usePlaces(on = true) {
  const [data, setData] = useState<Awaited<ReturnType<typeof loadPlaces>> | null>(null);
  const reload = useCallback(() => loadPlaces().then(setData, () => undefined), []); // ไม่มีร้านบนแผนที่ก็ยังปักหมุดได้
  useEffect(() => { if (on) void reload(); }, [on, reload]);
  const places = useMemo(() => (data ? mergePlaces(data.base, data.edits ?? []) : NONE), [data]);
  return { data, places, reload };
}

export function usePlaceLayer(map: MapView | null, places: Place[]) {
  useEffect(() => {
    if (!map) return;
    const draw = () => { if (map.hasImage('place-food')) void map.getSource<GeoJSONSource>(PLACES)?.setData(placeData(places)); };
    draw();
    const l = map.on('load', draw); // ไอคอนใส่ไว้ตอนแผนที่โหลดเสร็จ
    return () => l.unsubscribe();
  }, [map, places]);
}
