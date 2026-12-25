import 'maplibre-gl/dist/maplibre-gl.css';
import { type LngLatLike, Map as MapView, Marker, setWorkerUrl } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { useEffect, useRef, useState } from 'react';
import type { Spot } from '../domain/delivery';
import { placeImages, type PlaceLook } from './place-layer';
import { loadStyle, ROUTE_ARROW } from './style';

setWorkerUrl(workerUrl);

export type { MapView };
export const lngLat = (s: Spot): LngLatLike => [s.lng, s.lat];

/** หัวลูกศรขาว ชี้ไปทางขวาตามทิศของเส้น */
function arrowImage(): ImageData {
  const c = Object.assign(document.createElement('canvas'), { width: 32, height: 32 }).getContext('2d')!;
  Object.assign(c, { strokeStyle: '#fff', lineWidth: 6, lineCap: 'round', lineJoin: 'round' });
  c.stroke(new Path2D('M12 8l9 8-9 8'));
  return c.getImageData(0, 0, 32, 32);
}

export function useMap(start: { center: Spot; zoom: number; /** ซ่อนร้านและสถานที่ของแผนที่เดิม */ quiet?: boolean; /** เตรียมชั้นสถานที่ของเราไว้ให้ usePlaceLayer ใส่ข้อมูล */ places?: PlaceLook }) {
  const ref = useRef<HTMLDivElement>(null);
  const [first] = useState(start);
  const [map, setMap] = useState<MapView | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let gone = false;
    let made: MapView | undefined;
    loadStyle(first.quiet ?? false, first.places).then((style) => {
      if (gone) return;
      made = new MapView({
        container: ref.current!, style, center: lngLat(first.center), zoom: first.zoom,
        dragRotate: false, pitchWithRotate: false, touchPitch: false, keyboard: false, attributionControl: { compact: true },
        locale: { 'Map.Title': 'แผนที่', 'AttributionControl.ToggleAttribution': 'ที่มาของแผนที่' },
      });
      made.touchZoomRotate.disableRotation();
      const drawn = made;
      // ใช้ on ไม่ใช่ once เพราะ MapLibre เรียก once หลังสุด ตัวที่ใส่ข้อมูลจะหาไอคอนไม่เจอ
      drawn.on('load', () => {
        drawn.addImage(ROUTE_ARROW, arrowImage(), { pixelRatio: 2 });
        if (first.places) for (const [id, image] of placeImages()) drawn.addImage(id, image, { pixelRatio: 2 });
      });
      setMap(made);
    }).catch(() => { if (!gone) setFailed(true); }); // ไม่มีเน็ต หรือเครื่องวาดแผนที่ไม่ได้
    return () => { gone = true; made?.remove(); };
  }, [first]);
  return { ref, map, failed };
}

const GLIDE_MS = 1000;
const calm = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
/** วาง element บนแผนที่ และเลื่อนไปจุดใหม่อย่างนุ่มนวล */
export function pinElement(map: MapView, element: HTMLElement, at: Spot) {
  let now = at;
  let frame = 0;
  const marker = new Marker({ element, anchor: 'top-left' }).setLngLat(lngLat(at)).addTo(map);
  return {
    move(to: Spot) {
      cancelAnimationFrame(frame);
      const from = now;
      const began = performance.now();
      const step = (time: number) => {
        const k = calm() ? 1 : Math.min(1, Math.max(0, (time - began) / GLIDE_MS));
        now = { lat: from.lat + (to.lat - from.lat) * k, lng: from.lng + (to.lng - from.lng) * k };
        marker.setLngLat(lngLat(now));
        if (k < 1) frame = requestAnimationFrame(step);
      };
      frame = requestAnimationFrame(step);
    },
    remove() { cancelAnimationFrame(frame); marker.remove(); },
  };
}
