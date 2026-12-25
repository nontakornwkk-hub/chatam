import { useEffect, useRef } from 'react';
import { formatBaht } from '../domain/money';
import { readyAt, type Slot } from '../domain/shop';
import type { OnlineShop } from '../domain/table-order';
import { Icon } from '../ui/Icon';
import { clock, dayName } from './time';

export type Mode = 'pickup' | 'delivery';
export const slotKey = (s: Pick<Slot, 'day' | 'time'>) => `${s.day} ${s.time}`;
/** ประโยคใต้รอบ บอกคิวและเวลาที่น่าจะได้ */
export const slotNote = (mode: Mode, s: Slot, shop: OnlineShop) =>
  mode === 'delivery' ? `ออกจากร้าน ${dayName(s.at)} ${s.time}` : `${s.orders ? `มีคิวก่อนหน้า ${s.orders} คิว (${s.pieces} ชิ้น)` : 'ยังไม่มีคิวก่อนหน้า'} · พร้อมรับประมาณ ${clock(readyAt(s, Date.now(), shop.pickup.pieceMin))}`;

type Props = { mode: Mode; shop: OnlineShop; slot: Slot | null; onPick: (s: Slot) => void };
export function SlotPicker({ mode, shop, slot, onPick }: Props) {
  const slots = shop.slots[mode];
  const strip = useRef<HTMLDivElement>(null);
  const picked = slot && slotKey(slot);
  // รอบที่เลือกต้องเห็นเสมอ
  useEffect(() => {
    const on = strip.current?.querySelector<HTMLElement>('[aria-pressed=true]');
    if (on) strip.current!.scrollTo({ left: on.offsetLeft - 16 });
  }, [picked, mode]);
  const later = slots[0] && dayName(slots[0].at) !== 'วันนี้' ? ` ${dayName(slots[0].at)}` : '';
  return (
    <section aria-label={mode === 'pickup' ? 'รอบมารับ' : 'รอบส่ง'} className="rounded-[1.75rem] bg-panel py-4">
      <div className="flex items-baseline justify-between gap-3 px-4">
        <h2 className="font-semibold">{mode === 'pickup' ? 'เลือกรอบมารับ' : 'เลือกรอบส่ง'}{later}</h2>
        <p className="text-sm text-stone-600">{mode === 'pickup' ? `รอบละ ${shop.pickup.capacity} ชิ้น` : shop.byKm ? 'ค่าส่งคิดตามระยะ' : shop.fee ? `ค่าส่ง ${formatBaht(shop.fee)} บาท` : 'ส่งฟรี'}</p>
      </div>
      {slots.length === 0 ? <p className="px-4 pt-2 text-stone-600">ตอนนี้ยังไม่มีรอบที่เปิดรับ</p> : (
        <div ref={strip} className="relative mt-3 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none]">
          {slots.map((s) => {
            const on = slotKey(s) === picked;
            return (
              <button key={slotKey(s)} type="button" disabled={s.left === 0} aria-pressed={on} onClick={() => onPick(s)}
                className="min-w-22 shrink-0 rounded-[1.1rem] bg-white px-3 py-2 text-left leading-snug disabled:bg-stone-200 disabled:text-stone-500 aria-pressed:bg-ink aria-pressed:text-white">
                <span className="block font-semibold tabular-nums">{s.time}</span>{' '}
                <span className={`block text-sm ${on ? 'text-brand' : s.left ? 'text-stone-600' : ''}`}>{s.left === 0 ? 'เต็มแล้ว' : `ว่าง ${s.left} ${mode === 'pickup' ? 'ชิ้น' : 'บิล'}`}</span>
              </button>
            );
          })}
        </div>
      )}
      {slot && <p className="mt-3 flex items-start gap-2 px-4 text-sm"><Icon name="clock" className="size-5 text-orange-700" />{slotNote(mode, slot, shop)}</p>}
    </section>
  );
}
