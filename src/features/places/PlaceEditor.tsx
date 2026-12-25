import { type FormEvent, useEffect, useMemo, useState } from 'react';
import { getBackend } from '../../backend';
import type { Spot } from '../../domain/delivery';
import { findPlaces, type PlaceEdit, placeCall } from '../../domain/place';
import { metersBetween, shortDistance } from '../../domain/route';
import { PLACE_LAYERS } from '../../map/place-layer';
import { HomePin } from '../../map/PinPicker';
import { lngLat, useMap } from '../../map/use-map';
import { usePlaceLayer, usePlaces } from '../../map/use-places';
import { Dialog } from '../../ui/Dialog';
import { Icon } from '../../ui/Icon';
import { saveAndRefresh } from '../menu/save';
import { PlaceForm } from './PlaceForm';
import { PlaceList, type ListedPlace } from './PlaceList';

/** กลางเมืองสะเดา ใช้เมื่อร้านยังไม่มีหมุด */
const SADAO: Spot = { lat: 6.638, lng: 100.423 };
/** ซูมไกลกว่านี้จุดคลาดได้หลายร้อยเมตร */
const MIN_ZOOM = 15;
/** ไอคอนเล็กกว่านิ้ว นับการแตะใกล้ ๆ ด้วย */
const REACH = 16;
type Ask = { title: string; text: string; yes: string; no: string; run: () => void };

/** ดูและแก้สถานที่บนแผนที่ ระหว่างแก้ หมุดอยู่กลางจอและเลื่อนแผนที่เพื่อย้าย เหมือนหน้าปักหมุดบ้าน */
export function PlaceEditor({ shop, onClose }: { shop: Spot | null; onClose: () => void }) {
  const { ref, map, failed } = useMap({ center: shop ?? SADAO, zoom: 15.5, places: 'clear' });
  const { data, places, reload } = usePlaces();
  const [draft, setDraft] = useState<PlaceEdit | null>(null);
  const [query, setQuery] = useState('');
  const [near, setNear] = useState(true);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [ask, setAsk] = useState<Ask | null>(null);

  const all = useMemo<ListedPlace[]>(() => {
    const edits = data?.edits ?? [];
    const own = new Set(data?.base.map((p) => p.id));
    const changed = new Set(edits.map((e) => e.id));
    const tag = (id: string) => (!own.has(id) ? 'เพิ่มเอง' : changed.has(id) ? 'แก้แล้ว' : undefined);
    return [...places.map((p) => ({ ...p, hidden: false, tag: tag(p.id) })), ...edits.filter((e) => e.hidden).map((e) => ({ ...e, tag: 'ซ่อนอยู่' }))];
  }, [data, places]);
  const base = data?.base.find((p) => p.id === draft?.id);
  const before = all.find((p) => p.id === draft?.id);
  const moved = draft && before ? metersBetween(before, draft) : 0;
  const dirty = draft !== null && (before ? draft.name.trim() !== before.name || draft.kind !== before.kind || moved > 0 : draft.name.trim() !== '');
  const editingId = draft?.id ?? null;
  usePlaceLayer(map, useMemo(() => (editingId ? places.filter((p) => p.id !== editingId) : places), [places, editingId]));

  const open = ({ id, name, kind, lat, lng, hidden }: PlaceEdit) => {
    setDraft({ id, name, kind, lat, lng, hidden });
    setNote(null);
    map?.easeTo({ center: [lng, lat], zoom: Math.max(17, map.getZoom()), duration: 600 });
  };
  const add = () => {
    const { lat, lng } = map!.getCenter();
    open({ id: crypto.randomUUID(), name: '', kind: 'food', lat, lng, hidden: false });
  };

  // แตะไอคอนเพื่อเปิด เฉพาะตอนยังไม่ได้แก้อะไร
  useEffect(() => {
    if (!map || editingId || !data?.edits) return;
    const l = map.on('click', (e) => {
      if (!map.getLayer(PLACE_LAYERS[0]!)) return;
      const { x, y } = e.point;
      const hits = map.queryRenderedFeatures([[x - REACH, y - REACH], [x + REACH, y + REACH]], { layers: PLACE_LAYERS });
      const found = hits.flatMap((h) => all.find((p) => p.id === h.properties.id) ?? []);
      const off = (p: Spot) => { const at = map.project(lngLat(p)); return Math.hypot(at.x - x, at.y - y); };
      const hit = found.sort((a, b) => off(a) - off(b))[0];
      if (hit) open(hit);
    });
    return () => l.unsubscribe();
  });
  // ย้ายจุดเมื่อลากแผนที่เท่านั้น ซูมต้องไม่ทำให้จุดขยับ
  useEffect(() => {
    if (!map || !editingId) return;
    let dragged = false;
    const around = (at?: { around: 'center' }) => { for (const zoom of [map.scrollZoom, map.touchZoomRotate]) { zoom.disable(); zoom.enable(at); } };
    around({ around: 'center' });
    map.doubleClickZoom.disable();
    const listeners = [
      map.on('dragstart', () => { dragged = true; }),
      map.on('moveend', () => { if (dragged) { const { lat, lng } = map.getCenter(); setDraft((d) => d && { ...d, lat, lng }); } }),
      map.on('zoom', () => setNear(map.getZoom() >= MIN_ZOOM)),
    ];
    return () => { listeners.forEach((l) => l.unsubscribe()); around(); map.doubleClickZoom.enable(); };
  }, [map, editingId]);

  const send = async (work: ['remove_place', { id: string }] | ['save_place', PlaceEdit], done: string) => {
    setAsk(null);
    setBusy(true);
    const problem = await saveAndRefresh(() => getBackend().call(work[0], work[1]));
    if (!problem) { await reload(); setDraft(null); setQuery(''); }
    setBusy(false);
    setNote(problem ? { ok: false, text: problem } : { ok: true, text: done });
  };
  const save = (e: FormEvent) => {
    e.preventDefault();
    if (draft && !busy) void send(placeCall(base, { ...draft, name: draft.name.trim() }), 'บันทึกแล้ว');
  };
  const leave = (then: () => void) => {
    if (busy) return;
    if (!dirty) return then();
    setAsk({ title: 'มีการแก้ไขที่ยังไม่เก็บ', text: 'ถ้าออกตอนนี้ สิ่งที่แก้ไว้จะหาย', yes: 'ทิ้งที่แก้ไว้', no: 'แก้ต่อ', run: () => { setAsk(null); then(); } });
  };
  /** ซ่อนหรือแสดงใช้ข้อมูลที่บันทึกไว้ ไม่เอาสิ่งที่พิมพ์ค้างไปด้วย */
  const show = (hidden: boolean) => { if (before) { const { id, name, kind, lat, lng } = before; void send(placeCall(base, { id, name, kind, lat, lng, hidden }), hidden ? 'ซ่อนแล้ว เอากลับได้จากรายการที่แก้ไว้' : 'แสดงบนแผนที่แล้ว'); } };
  const remove = () => setAsk({ title: `ลบ ${before!.name}?`, text: 'สถานที่ที่เพิ่มเองลบแล้วเอากลับไม่ได้', yes: 'ยืนยันลบ', no: 'ไม่ลบ', run: () => void send(['remove_place', { id: draft!.id }], 'ลบแล้ว') });

  const lost = data?.edits === null;
  return (
    <>
      <Dialog full title="สถานที่บนแผนที่" onClose={() => leave(onClose)}>
        <div className="flex h-full flex-col gap-3">
          <div className="flex items-center justify-between gap-3 pl-2"><h2 className="text-xl font-bold">สถานที่บนแผนที่</h2><button type="button" className="btn-soft" onClick={() => leave(onClose)}>ปิด</button></div>
          <div className="flex min-h-0 flex-1 gap-3 max-lg:flex-col">
            <div role="region" aria-label="แผนที่สถานที่" className="relative min-h-40 min-w-0 flex-1 overflow-hidden rounded-[1.75rem] bg-panel max-md:[&_.maplibregl-ctrl-attrib]:text-[0.625rem]! max-md:[&_.maplibregl-ctrl-attrib-inner]:whitespace-nowrap">
              <div ref={ref} className="size-full" />
              {!map && <p role="status" className="absolute inset-0 grid place-items-center p-6 text-center font-semibold text-stone-600">{failed ? 'เปิดแผนที่ไม่ได้ เช็กเน็ตแล้วลองอีกครั้ง' : 'กำลังเปิดแผนที่…'}</p>}
              {map && draft && <HomePin className="absolute top-1/2 left-1/2" />}
            </div>
            <section aria-label={draft ? 'แก้สถานที่' : 'รายการสถานที่'} className="side-width flex shrink-0 flex-col overflow-y-auto rounded-[1.75rem] bg-panel p-4 max-lg:max-h-[56dvh] max-lg:w-full">
              {note && <p role={note.ok ? 'status' : 'alert'} className={`mb-3 rounded-2xl px-4 py-3 font-semibold ${note.ok ? 'bg-mint' : 'bg-red-100 text-red-900'}`}>{note.text}</p>}
              {lost ? (
                <div role="alert" className="space-y-3 text-center"><p className="font-semibold">ดึงรายการที่แก้ไว้ไม่ได้ เช็กเน็ตแล้วลองอีกครั้ง</p><button type="button" className="btn-dark w-full" onClick={() => void reload()}>ลองอีกครั้ง</button></div>
              ) : draft ? (
                <PlaceForm draft={draft} isNew={!before} moved={moved > 0 ? shortDistance(moved) : null} ready={near || (!!before && moved === 0)} busy={busy} dirty={dirty}
                  onChange={(change) => { setDraft({ ...draft, ...change }); setNote(null); }} onSave={save} onCancel={() => leave(() => setDraft(null))}
                  onHide={before && base ? () => show(!before.hidden) : undefined}
                  onReset={base && before?.tag && !before.hidden ? () => void send(['remove_place', { id: draft.id }], 'กลับเป็นข้อมูลเดิมแล้ว') : undefined}
                  onRemove={before && !base ? remove : undefined} />
              ) : (
                <PlaceList query={query} onQuery={(q) => { setQuery(q); setNote(null); }} found={findPlaces(all, query, 30)} mine={all.filter((p) => p.tag)} ready={!!map && !!data} onOpen={open} onAdd={add} />
              )}
            </section>
          </div>
        </div>
      </Dialog>
      {ask && (
        <Dialog title={ask.title} onClose={() => setAsk(null)}>
          <p className="mb-4">{ask.text}</p>
          <div className="flex gap-2">
            <button className="btn-soft min-h-14 flex-1 text-red-700" onClick={ask.run}><Icon name="close" className="size-5" />{ask.yes}</button>
            <button className="btn-main min-h-14 flex-1" onClick={() => setAsk(null)}>{ask.no}</button>
          </div>
        </Dialog>
      )}
    </>
  );
}
