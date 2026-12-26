import { useEffect } from 'react';
import type { Spot } from '../domain/delivery';
import { HomePin } from './PinPicker';
import { lngLat, useMap } from './use-map';
import { usePlaceLayer, usePlaces } from './use-places';

/** แผนที่เล็กให้ดูว่าหมุดอยู่ถูกที่ไหม เลื่อนไม่ได้ */
export function PinPreview({ spot }: { spot: Spot }) {
  const { ref, map, failed } = useMap({ center: spot, zoom: 16.5, places: 'clear' });
  const { places } = usePlaces();
  usePlaceLayer(map, places);
  const { lat, lng } = spot;
  useEffect(() => { map?.jumpTo({ center: lngLat({ lat, lng }) }); }, [map, lat, lng]);
  if (failed) return <p className="grid h-full place-items-center px-4 text-center text-stone-700">เปิดแผนที่ไม่ได้ แต่หมุดยังอยู่</p>;
  return <div inert aria-hidden className="relative size-full"><div ref={ref} className="size-full" />{map && <HomePin className="absolute top-1/2 left-1/2" />}</div>;
}
