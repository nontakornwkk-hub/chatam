import { type ReactNode, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Spot } from '../domain/delivery';
import { type MapView, pinElement } from './use-map';

/** วางเนื้อหาบนแผนที่ มุมซ้ายบนของเนื้อหาอยู่ตรงพิกัด */
export function Marker({ map, at, top, children }: { map: MapView; at: Spot; /** อยู่บนหมุดอื่น */ top?: boolean; children: ReactNode }) {
  const [el] = useState(() => {
    const div = document.createElement('div');
    div.className = 'font-sans'; // แผนที่ตั้งฟอนต์ของตัวเองไว้
    return div;
  });
  const [first] = useState(at);
  const pin = useRef<ReturnType<typeof pinElement>>(null);
  useEffect(() => {
    const p = pinElement(map, el, first);
    pin.current = p;
    return () => p.remove();
  }, [map, el, first]);
  useEffect(() => { pin.current?.move({ lat: at.lat, lng: at.lng }); }, [at.lat, at.lng]);
  useEffect(() => { el.style.zIndex = top ? '2' : '1'; }, [el, top]);
  return createPortal(children, el);
}
