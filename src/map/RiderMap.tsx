import { type ReactNode, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Spot } from '../domain/delivery';
import { Icon } from '../ui/Icon';
import { pinElement, useMap } from './google';
import { HomePin } from './PinPicker';

function Marker({ map, at, children }: { map: google.maps.Map; at: Spot; children: ReactNode }) {
  const [el] = useState(() => document.createElement('div'));
  const [first] = useState(at);
  const pin = useRef<ReturnType<typeof pinElement>>(null);
  useEffect(() => {
    const p = pinElement(map, el, first);
    pin.current = p;
    return () => p.remove();
  }, [map, el, first]);
  useEffect(() => { pin.current?.move({ lat: at.lat, lng: at.lng }); }, [at.lat, at.lng]);
  return createPortal(children, el);
}

/** จุดคนส่งและบ้านของลูกค้า ไม่วาดเส้นทาง old คือสัญญาณขาดช่วง */
export function RiderMap({ mapKey, rider, home, old }: { mapKey: string; rider: Spot; home: Spot | null; old: boolean }) {
  const { ref, map, failed } = useMap(mapKey, { center: rider, zoom: 15 });
  const [follow, setFollow] = useState(true);
  const fitted = useRef(false);
  useEffect(() => {
    if (!map) return;
    const l = map.addListener('dragstart', () => setFollow(false));
    return () => l.remove();
  }, [map]);
  const { lat, lng } = rider;
  const [homeLat, homeLng] = [home?.lat, home?.lng];
  useEffect(() => {
    if (!map || !follow) { fitted.current = false; return; }
    if (fitted.current && map.getBounds()?.contains({ lat, lng })) return;
    if (homeLat === undefined || homeLng === undefined) map.panTo({ lat, lng });
    else {
      const both = new google.maps.LatLngBounds().extend({ lat, lng }).extend({ lat: homeLat, lng: homeLng });
      map.setOptions({ maxZoom: 16 }); // บ้านใกล้มากก็ไม่ซูมจนมองไม่ออกว่าอยู่ไหน
      map.fitBounds(both, 64);
      google.maps.event.addListenerOnce(map, 'idle', () => map.setOptions({ maxZoom: null }));
    }
    fitted.current = true;
  }, [map, follow, lat, lng, homeLat, homeLng]);

  if (failed) return null;
  return (
    <div role="region" aria-label="แผนที่คนส่ง" className="relative h-[42dvh] min-h-64 shrink-0 overflow-hidden rounded-[1.75rem] bg-panel">
      <div ref={ref} className="size-full" />
      {map && home && <Marker map={map} at={home}><HomePin /></Marker>}
      {map && (
        <Marker map={map} at={rider}>
          <span role="img" aria-label="คนส่ง" className={`grid size-12 -translate-1/2 place-items-center rounded-full border-4 border-white bg-brand shadow-lg ${old ? 'opacity-50' : ''}`}><Icon name="scooter" /></span>
        </Marker>
      )}
      {!follow && <button className="btn-soft absolute right-3 bottom-8 shadow-md" onClick={() => setFollow(true)}><Icon name="locate" className="size-5" />ดูคนส่ง</button>}
    </div>
  );
}
