import { useState } from 'react';
import { type DeliveryDraft, parseMapUrl } from '../../domain/delivery';
import { type BillMember, parsePhone } from '../../domain/member';
import { parseBaht } from '../../domain/money';
import { EditDialog, Field, PRICE_PROBLEM } from '../menu/form-parts';
import { RoundPicker } from './RoundPicker';
import { blockOf, type Rounds } from './use-rounds';

type Props = { rounds: Rounds; current: DeliveryDraft | null; member: BillMember | null; onSave: (d: DeliveryDraft) => void; onClose: () => void };

export function DeliveryDialog({ rounds, current, member, onSave, onClose }: Props) {
  const usable = (depart: string) => rounds.rounds.some((r) => r.depart === depart && blockOf(rounds, r) === null);
  const [form, setForm] = useState(() => ({
    depart: (current ? [current.depart] : rounds.rounds.map((r) => r.depart)).find(usable) ?? '',
    name: current?.name ?? member?.name ?? '', phone: current?.phone ?? member?.phone ?? '', address: current?.address ?? '', map: current?.mapUrl ?? '',
    fee: String((current?.fee ?? rounds.rules.fee) / 100),
  }));
  const set = (key: keyof typeof form) => (value: string) => setForm((f) => ({ ...f, [key]: value }));
  const [name, address, phone, fee] = [form.name.trim(), form.address.trim(), parsePhone(form.phone), parseBaht(form.fee)];
  const mapUrl = form.map.trim() ? parseMapUrl(form.map) : '';
  const valid = usable(form.depart) && !!name && !!address && phone !== null && fee !== null && mapUrl !== null;
  return (
    <EditDialog title="จัดส่ง" values={[form]} valid={valid} onClose={onClose}
      onSave={async () => { onSave({ day: rounds.day, depart: form.depart, name, phone: phone!, address, mapUrl: mapUrl!, fee: fee! }); return null; }}>
      <RoundPicker rounds={rounds} value={form.depart} onChange={set('depart')} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="ชื่อลูกค้า" value={form.name} maxLength={60} onChange={set('name')} />
        <Field label="เบอร์โทร" value={form.phone} numeric onChange={set('phone')} problem={form.phone !== '' && phone === null && 'ใส่เบอร์ไทย 9 หรือ 10 หลัก'} />
      </div>
      <Field label="ที่อยู่และจุดสังเกต" value={form.address} maxLength={300} onChange={set('address')} />
      <Field label="ลิงก์แผนที่จากลูกค้า (ไม่บังคับ)" value={form.map} maxLength={500} onChange={set('map')} problem={mapUrl === null && 'วางลิงก์ที่ขึ้นต้นด้วย https://'} />
      <Field label="ค่าส่ง" value={form.fee} numeric prefix="฿" onChange={set('fee')} problem={fee === null && PRICE_PROBLEM} />
    </EditDialog>
  );
}
