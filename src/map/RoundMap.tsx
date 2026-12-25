import { type GeoJSONSource, LngLatBounds } from 'maplibre-gl';
import { useEffect, useRef, useState } from 'react';
import type { DeliveryStatus, Spot } from '../domain/delivery';
import type { Path } from '../domain/route';
import type { Turn } from '../domain/turn';
import { Icon } from '../ui/Icon';
import { TurnIcon } from '../ui/TurnIcon';
import { Marker } from './Marker';
import { ROUTE } from './style';
import { useMap } from './use-map';
import { usePlaceLayer, usePlaces } from './use-places';

export type MapStop = { id: string; number: number; name: string; at: Spot; status: DeliveryStatus };
type Props = {
  shop: Spot | null; me: Spot | null; stops: MapStop[]; nextId: string | null; /** ช่วงแรกคือช่วงที่กำลังไป */ paths: Path[]; /** จุดที่ต้องเห็นพร้อมกัน */ frame: Spot[];
  /** ทิศของเส้นทางตรงที่อยู่ null คือยังไม่มีเส้นทางให้ตาม */ heading: number | null; turn: (Turn & { spot: Spot }) | null;
  /** เวลาและระยะเหนือหมุดของจุดถัดไป */ label: { id: string; text: string } | null; /** เป็นกรอบในหน้า ไม่ใช่เต็มจอ */ inset?: boolean; /** แตะหมุดเพื่อดูบิล */ onPick?: (id: string) => void;
};

const THAILAND: Spot = { lat: 13.2, lng: 101 };
const LATER = '#f5c49b';

/** ก่อนออกเห็นทั้งรอบ ระหว่างส่งกล้องตามหลังคนส่งและหันตามทาง */
export function RoundMap({ shop, me, stops, nextId, paths, frame, heading, turn, label, inset, onPick }: Props) {
  const start = me ?? shop ?? stops[0]?.at;
  const { ref, map, failed } = useMap({ center: start ?? THAILAND, zoom: start ? 13 : 5, quiet: true, places: inset ? 'faint' : undefined }); // ระหว่างขี่ไม่มีร้านมาแย่งสายตา
  usePlaceLayer(map, usePlaces(inset).places);
  const [view, setView] = useState<'follow' | 'whole' | 'free'>('follow');
  const canFollow = nextId !== null && me !== null && heading !== null;
  const following = view === 'follow' && canFollow;
  useEffect(() => {
    if (!map) return;
    const l = map.on('dragstart', () => setView('free'));
    return () => l.unsubscribe();
  }, [map]);
  useEffect(() => {
    if (!map) return;
    const features = paths.map((coordinates, i) => ({ type: 'Feature' as const, properties: i && nextId ? { color: LATER } : {}, geometry: { type: 'LineString' as const, coordinates } })).reverse();
    const draw = () => void map.getSource<GeoJSONSource>(ROUTE)?.setData({ type: 'FeatureCollection', features });
    draw();
    const l = map.on('load', draw);
    return () => l.unsubscribe();
  }, [map, paths, nextId]);

  // เห็นทั้งหมด: จัดกรอบใหม่เมื่อจุดที่ต้องเห็นเปลี่ยน
  const latest = useRef(frame);
  useEffect(() => { latest.current = frame; });
  const key = `${nextId} ${me !== null} ${stops.map((s) => `${s.at.lat},${s.at.lng}`).join(' ')} ${inset ? paths.map((p) => p.length).join() : ''}`;
  const whole = view !== 'free' && !following;
  useEffect(() => {
    if (!map || !whole) return;
    const fit = () => {
      const [first, ...rest] = latest.current;
      if (first) map.fitBounds(rest.reduce((b, s) => b.extend([s.lng, s.lat]), new LngLatBounds([first.lng, first.lat], [first.lng, first.lat])), { padding: inset ? (map.getContainer().clientHeight < 300 ? { top: 50, bottom: 34, left: 36, right: 36 } : { top: 64, bottom: 44, left: 56, right: 56 }) : { top: 120, bottom: 60, left: 50, right: 50 }, maxZoom: 16, bearing: 0, pitch: 0 });
    };
    fit();
    const l = map.on('resize', fit);
    return () => l.unsubscribe();
  }, [map, whole, key, inset]);

  // ตามคนส่ง: ตัวอยู่ค่อนล่างให้เห็นทางข้างหน้า ซูมที่ปรับเองคงไว้
  const near = useRef(false);
  const [lat, lng] = [me?.lat, me?.lng];
  useEffect(() => {
    if (!map || !following || lat === undefined || lng === undefined) { near.current = false; return; }
    const go = (duration: number) => {
      map.easeTo({ center: [lng, lat], bearing: heading!, pitch: 35, offset: [0, map.getContainer().clientHeight * 0.2], duration, ...(!near.current && { zoom: 17 }) });
      near.current = true;
    };
    go(near.current ? 900 : 1200);
    const l = map.on('resize', () => go(0));
    return () => l.unsubscribe();
  }, [map, following, lat, lng, heading]);

  return (
    <div role="region" aria-label="แผนที่รอบส่ง" className={`absolute inset-0 bg-panel ${inset ? 'max-md:[&_.maplibregl-ctrl-attrib]:m-0! max-md:[&_.maplibregl-ctrl-attrib]:text-[0.625rem]! max-md:[&_.maplibregl-ctrl-attrib-inner]:whitespace-nowrap' : 'max-md:[&_.maplibregl-ctrl-bottom-right]:bottom-6!'}`}>
      <div ref={ref} className="size-full" />
      {!map && <p role="status" className="absolute inset-0 grid place-items-center p-6 text-center font-semibold text-stone-600">{failed ? 'เปิดแผนที่ไม่ได้ แต่ยังส่งตามรายการได้' : 'กำลังเปิดแผนที่…'}</p>}
      {map && shop && <Marker map={map} at={shop}><span role="img" aria-label="ร้าน" className="grid size-10 -translate-1/2 place-items-center rounded-2xl border-3 border-white bg-ink text-white shadow-md"><Icon name="sell" className="size-5" /></span></Marker>}
      {map && stops.map((s) => {
        const next = s.id === nextId;
        const Pin = onPick ? 'button' : 'span';
        const look = s.status === 'delivered' ? 'size-8 bg-emerald-700 text-white' : s.status === 'failed' ? 'size-8 bg-red-700 text-white' : next ? 'size-13 bg-brand text-2xl text-ink' : 'size-10 bg-ink text-lg text-white';
        return (
          <Marker key={s.id} map={map} at={s.at} top={next || label?.id === s.id}>
            {label?.id === s.id && !following && <span className="absolute -translate-x-1/2 -translate-y-[calc(100%+2.1rem)] rounded-full bg-brand px-3 py-1 text-sm font-semibold whitespace-nowrap shadow-md after:absolute after:top-full after:left-1/2 after:-translate-x-1/2 after:-translate-y-px after:border-6 after:border-b-0 after:border-transparent after:border-t-brand">{label.text}</span>}
            <Pin role={onPick ? undefined : 'img'} onClick={onPick && (() => onPick(s.id))} aria-label={`จุดที่ ${s.number} ${s.name}${next ? ' จุดถัดไป' : ''}`} className={`grid -translate-1/2 place-items-center rounded-full border-3 border-white font-bold shadow-md after:absolute after:-inset-2 after:rounded-full ${look}`}>
              {s.status === 'pending' ? s.number : <Icon name={s.status === 'delivered' ? 'check' : 'close'} className="size-4" />}
            </Pin>
          </Marker>
        );
      })}
      {map && following && turn && (
        <Marker key={`${turn.spot.lat},${turn.spot.lng}`} map={map} at={turn.spot} top>
          <span aria-hidden className="absolute flex max-w-60 -translate-x-1/2 -translate-y-[calc(100%+0.9rem)] items-center gap-2 rounded-full bg-brand px-4 py-1.5 font-semibold whitespace-nowrap shadow-md after:absolute after:top-full after:left-1/2 after:-translate-x-1/2 after:-translate-y-px after:border-8 after:border-b-0 after:border-transparent after:border-t-brand"><TurnIcon kind={turn.kind} className="size-5" />{turn.street && <span className="truncate">{turn.street}</span>}</span>
        </Marker>
      )}
      {map && me && (
        <Marker map={map} at={me} top>
          <span role="img" aria-label="ตำแหน่งของคุณ" className="relative grid size-14 -translate-1/2 place-items-center rounded-full border-4 border-white bg-brand-tint shadow-lg">
            {heading !== null && <span aria-hidden className="absolute -inset-6" style={{ rotate: `${following ? 0 : heading}deg` }}><svg viewBox="0 0 40 24" className="mx-auto h-6 w-10 drop-shadow"><path d="M20 3L37 21Q20 13 3 21z" fill="#111" stroke="#fff" strokeWidth="3" strokeLinejoin="round" /></svg></span>}
            <Icon name="scooter" className="size-7" />
          </span>
        </Marker>
      )}
      {(view === 'free' || canFollow) && (
        <button className="btn-soft absolute right-3 bottom-16 shadow-md md:bottom-12" onClick={() => setView(following ? 'whole' : 'follow')}>
          <Icon name={following ? 'delivery' : 'locate'} className="size-5" />{following ? 'ดูทั้งทาง' : canFollow ? 'ตามตัวฉัน' : 'กลับมาที่เส้นทาง'}
        </button>
      )}
    </div>
  );
}
