import { useEffect, useRef, useState } from 'react';
import type { Spot } from '../domain/delivery';
import { isTrial } from '../ui/trial';

/** เครื่องทดลองเปิดแผนที่ได้โดยไม่มีคีย์ Google จะพิมพ์ลายน้ำทับไว้ */
export const hasMap = (key: string | undefined) => !!key || isTrial();

let loading: Promise<void> | null = null;
function loadMaps(key: string): Promise<void> {
  loading ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    const query = new URLSearchParams({ ...(key && { key }), v: 'quarterly', loading: 'async', language: 'th', region: 'TH', callback: 'chatamMapReady' });
    Object.assign(window, { chatamMapReady: resolve });
    script.src = `https://maps.googleapis.com/maps/api/js?${query}`;
    script.onerror = () => { loading = null; script.remove(); reject(new Error('MAPS')); };
    document.head.append(script);
  });
  return loading;
}

/** Google เรียกฟังก์ชันชื่อนี้เมื่อคีย์ผิดหรือไม่อนุญาตเว็บนี้ */
const refused = new Set<() => void>();
Object.assign(window, { gm_authFailure: () => refused.forEach((f) => f()) });

export function useMap(key: string, start: { center: Spot; zoom: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [first] = useState(start);
  const [map, setMap] = useState<google.maps.Map | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let gone = false;
    const fail = () => setFailed(true);
    refused.add(fail);
    loadMaps(key).then(() => {
      if (gone) return;
      setMap(new google.maps.Map(ref.current!, { ...first, disableDefaultUI: true, clickableIcons: false, gestureHandling: 'greedy', keyboardShortcuts: false }));
    }, fail);
    return () => { gone = true; refused.delete(fail); };
  }, [key, first]);
  return { ref, map, failed };
}

const GLIDE_MS = 1000;
const calm = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
/** วาง element บนแผนที่ และเลื่อนไปจุดใหม่อย่างนุ่มนวล ต้องเรียกหลังโหลดแผนที่แล้ว */
export function pinElement(map: google.maps.Map, el: HTMLElement, at: Spot) {
  let now = at;
  let frame = 0;
  el.style.position = 'absolute';
  class Pinned extends google.maps.OverlayView {
    override onAdd() { this.getPanes()!.floatPane.append(el); }
    override draw() {
      const p = this.getProjection()?.fromLatLngToDivPixel(new google.maps.LatLng(now));
      if (p) Object.assign(el.style, { left: `${p.x}px`, top: `${p.y}px` });
    }
    override onRemove() { el.remove(); }
  }
  const overlay = new Pinned();
  overlay.setMap(map);
  return {
    move(to: Spot) {
      cancelAnimationFrame(frame);
      const from = now;
      const began = performance.now();
      const step = (time: number) => {
        const k = calm() ? 1 : Math.min(1, Math.max(0, (time - began) / GLIDE_MS));
        now = { lat: from.lat + (to.lat - from.lat) * k, lng: from.lng + (to.lng - from.lng) * k };
        overlay.draw();
        if (k < 1) frame = requestAnimationFrame(step);
      };
      frame = requestAnimationFrame(step);
    },
    remove() { cancelAnimationFrame(frame); overlay.setMap(null); },
  };
}
