import { type GeoJSONSource, LngLatBounds } from 'maplibre-gl';
import { useEffect, useRef, useState } from 'react';
import type { Spot } from '../domain/delivery';
import type { Path } from '../domain/route';
import { Icon } from '../ui/Icon';
import { Marker } from './Marker';
import { HomePin } from './PinPicker';
import { ROUTE } from './style';
import { useMap } from './use-map';

/** จุดคนส่ง บ้านของลูกค้า และเส้นทางถ้ามี old คือสัญญาณขาดช่วง */
export function RiderMap({ rider, home, path, old }: { rider: Spot; home: Spot | null; path: Path | null; old: boolean }) {
  const { ref, map, failed } = useMap({ center: rider, zoom: 14, quiet: true });
  const [follow, setFollow] = useState(true);
  const fitted = useRef(false);
  useEffect(() => {
    if (!map) return;
    const l = map.on('dragstart', () => setFollow(false));
    return () => l.unsubscribe();
  }, [map]);
  useEffect(() => {
    if (!map) return;
    const draw = () => void map.getSource<GeoJSONSource>(ROUTE)?.setData({ type: 'FeatureCollection', features: path ? [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: path } }] : [] });
    draw();
    const l = map.on('load', draw); // ครั้งแรกแผนที่อาจยังโหลดไม่เสร็จ
    return () => l.unsubscribe();
  }, [map, path]);
  const { lat, lng } = rider;
  const [homeLat, homeLng] = [home?.lat, home?.lng];
  useEffect(() => {
    if (!map || !follow) { fitted.current = false; return; }
    if (fitted.current && map.getBounds().contains([lng, lat])) return;
    if (homeLat === undefined || homeLng === undefined) map.panTo([lng, lat]);
    // บ้านใกล้มากก็ไม่ซูมจนมองไม่ออกว่าอยู่ไหน
    else map.fitBounds((path ?? []).reduce((b, p) => b.extend(p), new LngLatBounds().extend([lng, lat]).extend([homeLng, homeLat])), { padding: 64, maxZoom: 15 });
    fitted.current = true;
  }, [map, follow, lat, lng, homeLat, homeLng, path]);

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
      {!follow && <button className="btn-soft absolute right-3 bottom-12 shadow-md" onClick={() => setFollow(true)}><Icon name="locate" className="size-5" />ดูคนส่ง</button>}
    </div>
  );
}
