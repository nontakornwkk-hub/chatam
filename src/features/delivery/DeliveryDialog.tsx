import { lazy, Suspense, useRef, useState } from 'react';
import { type DeliveryDraft, parseMapUrl, type Spot } from '../../domain/delivery';
import { feeFor, feeNote, kmText } from '../../domain/delivery-fee';
import { type BillMember, parsePhone } from '../../domain/member';
import { formatBaht, parseBaht, type Satang } from '../../domain/money';
import { Icon } from '../../ui/Icon';
import { EditDialog, Field, PRICE_PROBLEM } from '../menu/form-parts';
import { measure } from './actions';
import { RoundPicker } from './RoundPicker';
import { blockOf, closedOf, type Rounds } from './use-rounds';

const PinPicker = lazy(() => import('../../map/PinPicker').then((m) => ({ default: m.PinPicker })));

type Props = { rounds: Rounds; shop: Spot | null; /** ยอดสินค้าหลังหักส่วนลด */ goods: Satang; current: DeliveryDraft | null; member: BillMember | null; onSave: (d: DeliveryDraft) => void; onClose: () => void };

export function DeliveryDialog({ rounds, shop, goods, current, member, onSave, onClose }: Props) {
  const { rules } = rounds;
  const usable = (depart: string) => rounds.rounds.some((r) => r.depart === depart && blockOf(rounds, r) === null);
  const [form, setForm] = useState(() => ({
    depart: (current ? [current.depart] : rounds.rounds.filter((r) => !closedOf(rounds, r)).map((r) => r.depart)).find(usable) ?? '',
    name: current?.name ?? member?.name ?? '', phone: current?.phone ?? member?.phone ?? '', address: current?.address ?? '', map: current?.mapUrl ?? '',
  }));
  const [typed, setTyped] = useState(current?.typed ? String(current.fee / 100) : null);
  const [pin, setPin] = useState(current?.pin ?? null);
  const [meters, setMeters] = useState(current?.meters ?? null);
  const [measuring, setMeasuring] = useState(false);
  const [placing, setPlacing] = useState(false);
  const asked = useRef(0);
  const byKm = !!rules.km;
  const place = async (spot: Spot | null) => {
    const turn = ++asked.current;
    setPin(spot);
    setMeters(null);
    setMeasuring(!!spot && byKm && !!shop);
    if (!spot || !byKm || !shop) return;
    const found = await measure(shop, spot);
    if (asked.current !== turn) return; // ปักใหม่ระหว่างวัด
    setMeters(found);
    setMeasuring(false);
  };

  const set = (key: keyof typeof form) => (value: string) => setForm((f) => ({ ...f, [key]: value }));
  const quote = feeFor(rules, goods, meters);
  const feeText = typed ?? String(quote.fee / 100);
  const [name, address, phone, fee] = [form.name.trim(), form.address.trim(), parsePhone(form.phone), parseBaht(feeText)];
  const mapUrl = form.map.trim() ? parseMapUrl(form.map) : '';
  const valid = usable(form.depart) && !!name && !!address && phone !== null && fee !== null && mapUrl !== null && !measuring;
  const why = feeNote(rules, quote, meters);
  return (
    <>
      <EditDialog title="จัดส่ง" values={[form, typed, pin, meters]} valid={valid} onClose={onClose}
        onSave={() => { onSave({ day: rounds.day, depart: form.depart, name, phone: phone!, address, mapUrl: mapUrl!, fee: fee!, pin, meters, typed: typed !== null && fee !== quote.fee }); return Promise.resolve(null); }}>
        <RoundPicker rounds={rounds} value={form.depart} onChange={set('depart')} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="ชื่อลูกค้า" value={form.name} maxLength={60} onChange={set('name')} />
          <Field label="เบอร์โทร" value={form.phone} numeric onChange={set('phone')} problem={form.phone !== '' && phone === null && 'ใส่เบอร์ไทย 9 หรือ 10 หลัก'} />
        </div>
        <Field label="ที่อยู่และจุดสังเกต" value={form.address} maxLength={300} onChange={set('address')} />
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-[1.25rem] bg-panel p-3">
          <p role="status" className="min-w-40 flex-1"><span className="block font-semibold">{pin ? 'ปักหมุดบ้านแล้ว' : 'หมุดบ้าน'}</span>
            <span className="text-sm text-stone-600">{measuring ? 'กำลังวัดระยะ…' : meters !== null ? `${kmText(meters)} จากร้าน${byKm && fee !== null ? ` · ค่าส่ง ฿${formatBaht(fee)}` : ''}` : pin ? (byKm ? 'วัดระยะไม่ได้' : 'พร้อมนำทาง') : byKm ? 'ปักแล้วคิดค่าส่งให้เลย' : 'ไม่ปักตอนนี้ก็ได้ ลูกค้าปักเองจากลิงก์ได้'}</span></p>
          {pin && byKm && meters === null && !measuring && <button type="button" className="btn-soft shrink-0 px-4" onClick={() => void place(pin)}>วัดอีกครั้ง</button>}
          <button type="button" className="btn-soft shrink-0 px-4" onClick={() => setPlacing(true)}><Icon name="locate" className="size-5" />{pin ? 'แก้หมุดบ้าน' : 'ปักหมุดบ้าน'}</button>
        </div>
        <div>
          <Field label="ค่าส่ง" value={feeText} numeric prefix="฿" onChange={setTyped} problem={fee === null && PRICE_PROBLEM} />
          {typed !== null && fee !== quote.fee ? (
            <p className="mt-1 flex flex-wrap items-center gap-2 text-sm">ราคาที่คุณใส่เอง<button type="button" className="btn-soft px-4" onClick={() => setTyped(null)}>ใช้ราคาที่คิดให้ ฿{formatBaht(quote.fee)}</button></p>
          ) : why && !measuring && <p className={`mt-1 text-sm ${quote.far || quote.why === 'unknown' ? 'font-semibold text-amber-900' : 'text-stone-600'}`}>{why}</p>}
        </div>
        <Field label="ลิงก์แผนที่จากลูกค้า (ไม่บังคับ)" value={form.map} maxLength={500} onChange={set('map')} problem={mapUrl === null && 'วางลิงก์ที่ขึ้นต้นด้วย https://'} />
      </EditDialog>
      {placing && <Suspense><PinPicker title="หมุดบ้านลูกค้า" confirm="ใช้หมุดนี้" spot={pin} shop={shop} onSave={(s) => { void place(s); return Promise.resolve(null); }} onRemove={() => { void place(null); return Promise.resolve(null); }} onClose={() => setPlacing(false)} /></Suspense>}
    </>
  );
}
