import { type FormEvent, useState } from 'react';
import { getBackend } from '../../backend';
import type { PointRules } from '../../domain/member';
import { formatBaht } from '../../domain/money';
import { Pick, Picks } from '../menu/form-parts';
import { saveAndRefresh } from '../menu/save';

const whole = (text: string, max: number) => (/^\d{1,6}$/.test(text.trim()) && Number(text) >= 1 && Number(text) <= max ? Number(text) : null);

export function PointsForm({ rules }: { rules: PointRules }) {
  const [on, setOn] = useState(rules.on);
  const [form, setForm] = useState({ earn: String(rules.earnPer / 100), points: String(rules.redeemPoints), value: String(rules.redeemValue / 100) });
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [earn, points, value] = [whole(form.earn, 10_000), whole(form.points, 100_000), whole(form.value, 10_000)];
  const field = (key: keyof typeof form, label: string) => (
    <label className="block"><span className="mb-1 block font-semibold">{label}</span>
      <input className="field" inputMode="numeric" value={form[key]} onChange={(e) => { setForm({ ...form, [key]: e.target.value }); setMessage(null); }} />
    </label>
  );
  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (earn === null || points === null || value === null) return setMessage({ ok: false, text: 'ใส่ตัวเลขเต็มตั้งแต่ 1 ขึ้นไปให้ครบทุกช่อง' });
    setBusy(true);
    const failed = await saveAndRefresh(() => getBackend().call('save_point_rules', { on, earnPer: earn * 100, redeemPoints: points, redeemValue: value * 100 }));
    setBusy(false);
    setMessage(failed ? { ok: false, text: failed } : { ok: true, text: 'บันทึกแล้ว ใช้กับบิลต่อไป' });
  };
  return (
    <form onSubmit={save} className="card space-y-4 p-5" noValidate>
      <h2 className="text-xl font-semibold">แต้มสมาชิก</h2>
      <Picks legend="สะสมแต้มตอนขาย">
        <Pick group="points-on" label="เปิด" checked={on} onChange={() => { setOn(true); setMessage(null); }} />
        <Pick group="points-on" label="ปิด" checked={!on} onChange={() => { setOn(false); setMessage(null); }} />
      </Picks>
      {on ? (
        <>
          <div className="grid gap-3 sm:grid-cols-3">{field('earn', 'ได้ 1 แต้มทุก (บาท)')}{field('points', 'แลกครั้งละ (แต้ม)')}{field('value', 'ลดให้ (บาท)')}</div>
          {earn !== null && points !== null && value !== null && (
            <div className="flex items-center gap-4 rounded-2xl bg-white p-4">
              <span className="grid size-18 shrink-0 place-items-center rounded-full bg-brand text-xl font-bold tabular-nums">{Number(((value / (earn * points)) * 100).toFixed(1))}%</span>
              <p className="text-lg leading-snug"><span className="font-semibold">ซื้อครบ {formatBaht(earn * points * 100)} บาท ได้ลด {formatBaht(value * 100)} บาท</span><span className="block text-base text-stone-600">เท่ากับที่ร้านลดให้ลูกค้าประจำ</span></p>
            </div>
          )}
        </>
      ) : <p className="text-stone-600">ปุ่มสมาชิกจะหายจากหน้าขาย แต้มเดิมยังอยู่ครบ</p>}
      {message && <p role={message.ok ? 'status' : 'alert'} className={`rounded-2xl p-3 font-semibold ${message.ok ? 'bg-mint' : 'bg-red-100 text-red-900'}`}>{message.text}</p>}
      <button className="btn-main min-h-14 w-full text-lg" disabled={busy}>บันทึกเรื่องแต้ม</button>
    </form>
  );
}
