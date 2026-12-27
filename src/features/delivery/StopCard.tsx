import type { ReactNode } from 'react';
import type { DeliveryRules, Stop } from '../../domain/delivery';
import { navigateUrl } from '../../domain/delivery';
import { feeShort } from '../../domain/delivery-fee';
import { formatPhone } from '../../domain/member';
import { formatBaht } from '../../domain/money';
import { Dialog } from '../../ui/Dialog';
import { Icon, type IconName } from '../../ui/Icon';
import { PinDialog } from './PinButton';
import { SendLink } from './SendLink';

export const clock = (at: string) => new Date(at).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Bangkok' });
export const itemsOf = (o: Stop) => o.lines.map((l) => `${l.name} x${l.qty}`).join(', ');
export const nameOf = (s: Stop) => s.queueNo || 'รอเลขคิว';
/** ปุ่มเล็กใต้แต่ละจุด */
export const pill = 'inline-flex min-h-12 items-center justify-center gap-1.5 rounded-2xl px-3.5 text-sm font-semibold whitespace-nowrap max-xl:gap-1 max-xl:px-2';

const Note = ({ tone, children }: { tone: string; children: ReactNode }) => <span className={`rounded-lg px-2.5 py-0.5 text-sm font-semibold ${tone}`}>{children}</span>;

const Line = ({ icon, big, children }: { icon: IconName; big?: boolean; children: ReactNode }) => (
  <span className={`mt-0.5 flex gap-1.5 ${big ? '' : 'text-sm text-stone-700'}`}><Icon name={icon} className="mt-0.5 size-4 shrink-0 text-stone-500" /><span className="min-w-0 wrap-break-word">{children}</span></span>
);

type InfoProps = { stop: Stop; rules: DeliveryRules; big?: boolean; /** ระยะจากจุดก่อนหน้า */ far?: string; /** แตะที่ข้อความเพื่อเปิดเรื่องที่ใช้น้อย */ onOpen?: () => void };
/** ใคร ที่ไหน ของอะไร และเฉพาะเรื่องที่ต้องระวัง */
export function StopInfo({ stop, rules, big, far, onOpen }: InfoProps) {
  const d = stop.delivery;
  const short = feeShort(stop, rules);
  return (
    <div className="relative min-w-0 flex-1 leading-snug">
      {onOpen && <button className="absolute -inset-x-2 -inset-y-1.5 rounded-2xl active:bg-brand-soft" aria-label={`เพิ่มเติม ${nameOf(stop)}`} onClick={onOpen} />}
      <div className="pointer-events-none relative">
        <p className="flex items-center gap-1.5">
          <span className={`min-w-0 flex-1 font-semibold wrap-break-word ${big ? 'text-xl' : 'text-lg'}`}>{nameOf(stop)} · {d.name || 'ลบข้อมูลลูกค้าแล้ว'}</span>
          {far && <span className="shrink-0 text-sm text-stone-600">{far}</span>}
          {onOpen && <Icon name="down" className="size-5 shrink-0 -rotate-90 text-stone-500" />}
        </p>
        {d.address && <Line icon="navigate" big={big}>{d.address}</Line>}
        <Line icon="receipt" big={big}>{itemsOf(stop)}</Line>
      </div>
      {stop.note && <p className="mt-1 rounded-xl bg-amber-100 px-2 py-1 text-sm font-semibold text-amber-950">{stop.note}</p>}
      <p className="mt-1.5 flex flex-wrap gap-1.5 empty:hidden">
        {stop.status === 'waiting' && <Note tone="bg-amber-200 text-amber-950">รอทำ</Note>}
        {d.status === 'failed' && <Note tone="bg-red-100 text-red-800">ส่งไม่ได้: {d.reason}</Note>}
        {short > 0 && <Note tone="bg-butter">บ้านไกลขึ้น ค่าส่งขาด ฿{formatBaht(short)}</Note>}
      </p>
    </div>
  );
}

export type MoreAction = { label: string; icon: IconName; danger?: boolean; run: () => void };
export type StopMenuKind = 'more' | 'pin';
/** หน้าต่างของจุดไหนที่เปิดอยู่ */
export type Opened = { id: string; kind: StopMenuKind } | null;
type ToolsProps = { stop: Stop; /** ลิงก์ของวันก่อน ๆ หมดอายุแล้ว */ noLink?: boolean; /** งานที่ต้องทำกับบิลนี้ตอนนี้ */ children?: ReactNode; onPin: () => void };
/** ปุ่มที่ใช้ทุกบิล และเรื่องที่ยังขาด ที่เหลืออยู่ในหน้าต่างของบิล */
export function StopTools({ stop, noLink, children, onPin }: ToolsProps) {
  const d = stop.delivery;
  const name = nameOf(stop);
  return (
    <div className="mt-2 flex flex-wrap gap-1.5">
      {children}
      {d.code && !noLink && <SendLink stop={stop} />}
      {d.status === 'pending' && d.code && !d.pin && <button className={`${pill} bg-butter active:brightness-95`} aria-label={`ปักหมุด ${name}`} onClick={onPin}><Icon name="locate" className="size-5" />ปักหมุด</button>}
      {d.phone && <a className={`${pill} bg-panel active:bg-stone-300`} href={`tel:${d.phone}`} aria-label={`โทรหา ${name} ${formatPhone(d.phone)}`}><Icon name="phone" className="size-5" />โทร</a>}
    </div>
  );
}

/** หน้าต่างของจุดหนึ่ง วางไว้ระดับหน้า เพราะการ์ดย้ายที่ได้ทุกครั้งที่ลำดับหรือสถานะเปลี่ยน */
export function StopMenu({ stop, kind, more, onOpen }: { stop: Stop; kind: StopMenuKind; more: MoreAction[]; onOpen: (kind: StopMenuKind | null) => void }) {
  const d = stop.delivery;
  const name = nameOf(stop);
  const close = () => onOpen(null);
  if (kind === 'pin') return <PinDialog stop={stop} name={name} onClose={() => onOpen('more')} />;
  const side = 'btn-soft min-h-14 flex-1 px-2 whitespace-nowrap';
  return (
    <Dialog sheet title={`${name} · ${d.name || 'ลบข้อมูลลูกค้าแล้ว'}`} onClose={close}>
      {d.address && <p className="mb-3">{d.address}</p>}
      {d.pinNote && <p className="mb-3 rounded-2xl bg-butter px-3 py-2 font-semibold wrap-break-word">หน้าบ้าน: {d.pinNote}</p>}
      <div className="rounded-[1.4rem] bg-panel px-4 py-2">
        <ul className="divide-y divide-stone-200">
          {stop.lines.map((l) => (
            <li key={l.id} className="flex items-start gap-3 py-2">
              <span className="grid h-8 min-w-8 place-items-center rounded-lg bg-brand-tint px-2 font-bold">{l.qty}</span>
              <span className="min-w-0 flex-1 leading-snug"><span className="block font-semibold wrap-break-word">{l.name}</span><span className="text-sm text-stone-600">{[...l.options.map((o) => o.name), l.note].filter(Boolean).join(', ')}</span></span>
            </li>
          ))}
        </ul>
        {stop.note && <p className="my-1 rounded-2xl bg-amber-100 px-3 py-2 font-semibold text-amber-950">{stop.note}</p>}
        <p className="border-t border-stone-200 pt-2 text-sm text-stone-600">จ่ายแล้ว {formatBaht(stop.total)} บาท รวมค่าส่ง {formatBaht(d.fee)} บาท</p>
      </div>
      <div className="mt-3 flex flex-wrap gap-2 empty:hidden">
        {d.phone && <a className={side} href={`tel:${d.phone}`} aria-label={`โทรหา ${name} ${formatPhone(d.phone)}`}><Icon name="phone" className="size-5" />โทร</a>}
        {d.address && <a className={side} href={navigateUrl(d)} target="_blank" rel="noopener noreferrer" aria-label={`นำทางไป ${name}`}><Icon name="navigate" className="size-5" />นำทาง</a>}
        {d.code && <button className={side} aria-label={`${d.pin ? 'แก้หมุด' : 'ปักหมุด'} ${name}`} onClick={() => onOpen('pin')}><Icon name="locate" className="size-5" />{d.pin ? 'แก้หมุด' : 'ปักหมุด'}</button>}
      </div>
      <div className="mt-2 grid gap-2 empty:hidden">
        {more.map((a) => <button key={a.label} className={`btn-soft min-h-14 justify-start ${a.danger ? 'text-red-700' : ''}`} onClick={() => { close(); a.run(); }}><Icon name={a.icon} className="size-5" />{a.label}</button>)}
      </div>
    </Dialog>
  );
}
