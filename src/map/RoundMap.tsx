import { type GeoJSONSource, LngLatBounds } from 'maplibre-gl';
import { useEffect, useRef, useState } from 'react';
import type { DeliveryStatus, Spot } from '../domain/delivery';
import type { Path } from '../domain/route';
import { Icon } from '../ui/Icon';
import { Marker } from './Marker';
import { ROUTE } from './style';
import { useMap } from './use-map';

export type MapStop = { id: string; number: number; name: string; at: Spot; status: DeliveryStatus };
type Props = { shop: Spot | null; me: Spot | null; stops: MapStop[]; nextId: string | null; /** ช่วงแรกคือช่วงที่กำลังไป */ paths: Path[]; /** จุดที่ต้องเห็นพร้อมกัน */ frame: Spot[] };

const THAILAND: Spot = { lat: 13.2, lng: 101 };

/** ทุกจุดของรอบเป็นเลข จุดถัดไปเป็นส้มใบใหญ่ */
export function RoundMap({ shop, me, stops, nextId, paths, frame }: Props) {
  const start = me ?? shop ?? stops[0]?.at;
  const { ref, map, failed } = useMap({ center: start ?? THAILAND, zoom: start ? 13 : 5 });
  const [follow, setFollow] = useState(true);
  useEffect(() => {
    if (!map) return;
    const l = map.on('dragstart', () => setFollow(false));
    return () => l.unsubscribe();
  }, [map]);
  useEffect(() => {
    if (!map) return;
    const features = paths.map((coordinates, i) => ({ type: 'Feature' as const, properties: i && nextId ? { color: '#8b8781' } : {}, geometry: { type: 'LineString' as const, coordinates } })).reverse();
    const draw = () => void map.getSource<GeoJSONSource>(ROUTE)?.setData({ type: 'FeatureCollection', features });
    draw();
    const l = map.on('load', draw);
    return () => l.unsubscribe();
  }, [map, paths, nextId]);

  // จัดกรอบใหม่เมื่อจุดที่ต้องเห็นเปลี่ยน หรือเมื่อคนส่งออกนอกจอ
  const latest = useRef(frame);
  useEffect(() => { latest.current = frame; });
  const key = `${nextId} ${me !== null} ${stops.map((s) => `${s.at.lat},${s.at.lng}`).join(' ')}`;
  useEffect(() => {
    if (!map || !follow) return;
    const fit = () => {
      const [first, ...rest] = latest.current;
      if (first) map.fitBounds(rest.reduce((b, s) => b.extend([s.lng, s.lat]), new LngLatBounds([first.lng, first.lat], [first.lng, first.lat])), { padding: { top: 90, bottom: 60, left: 50, right: 50 }, maxZoom: 16 });
    };
    fit();
    const l = map.on('resize', fit);
    return () => l.unsubscribe();
  }, [map, follow, key]);
  const [lat, lng] = [me?.lat, me?.lng];
  useEffect(() => {
    if (map && follow && lat !== undefined && lng !== undefined && !map.isMoving() && !map.getBounds().contains([lng, lat])) map.panTo([lng, lat]);
  }, [map, follow, lat, lng]);

  return (
    <div role="region" aria-label="แผนที่รอบส่ง" className="absolute inset-0 bg-panel max-md:[&_.maplibregl-ctrl-bottom-right]:bottom-6!">
      <div ref={ref} className="size-full" />
      {!map && <p role="status" className="absolute inset-0 grid place-items-center p-6 text-center font-semibold text-stone-600">{failed ? 'เปิดแผนที่ไม่ได้ แต่ยังส่งตามรายการได้' : 'กำลังเปิดแผนที่…'}</p>}
      {map && shop && <Marker map={map} at={shop}><span role="img" aria-label="ร้าน" className="grid size-10 -translate-1/2 place-items-center rounded-2xl border-3 border-white bg-ink text-white shadow-md"><Icon name="sell" className="size-5" /></span></Marker>}
      {map && stops.map((s) => {
        const next = s.id === nextId;
        const look = s.status === 'delivered' ? 'size-8 bg-emerald-700 text-white' : s.status === 'failed' ? 'size-8 bg-red-700 text-white' : next ? 'size-13 bg-brand text-2xl text-ink' : 'size-10 bg-ink text-lg text-white';
        return (
          <Marker key={s.id} map={map} at={s.at} top={next}>
            <span role="img" aria-label={`จุดที่ ${s.number} ${s.name}${next ? ' จุดถัดไป' : ''}`} className={`grid -translate-1/2 place-items-center rounded-full border-3 border-white font-bold shadow-md ${look}`}>
              {s.status === 'pending' ? s.number : <Icon name={s.status === 'delivered' ? 'check' : 'close'} className="size-4" />}
            </span>
          </Marker>
        );
      })}
      {map && me && <Marker map={map} at={me} top><span role="img" aria-label="ตำแหน่งของคุณ" className="grid size-11 -translate-1/2 place-items-center rounded-full border-4 border-brand bg-white shadow-lg"><Icon name="scooter" className="size-6" /></span></Marker>}
      {!follow && <button className="btn-soft absolute right-3 bottom-20 shadow-md" onClick={() => setFollow(true)}><Icon name="locate" className="size-5" />กลับมาที่เส้นทาง</button>}
    </div>
  );
}
