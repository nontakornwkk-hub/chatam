import { useState } from 'react';
import { type Stop, trackPath } from '../../domain/delivery';
import { Dialog } from '../../ui/Dialog';
import { Icon } from '../../ui/Icon';
import { isTrial } from '../../ui/trial';
import { markStop } from './actions';
import { nameOf, pill } from './StopCard';

/** มือถือเปิดหน้าต่างแชร์ของเครื่องให้เลือกแชต คอมพิวเตอร์คัดลอกข้อความไปวางเอง จำไว้ว่าบิลไหนส่งลิงก์แล้ว */
export function SendLink({ stop }: { stop: Stop }) {
  const [copied, setCopied] = useState(false);
  const [byHand, setByHand] = useState(false);
  const { code, depart, linkSent } = stop.delivery;
  const name = nameOf(stop);
  const url = window.location.origin + trackPath(code!);
  const text = `ดูสถานะการส่งบิล ${name} รอบ ${depart} ได้ที่ลิงก์นี้`;
  const sent = () => { if (!linkSent) void markStop(stop.id, { linkSent: true }); };
  const send = async () => {
    if ('share' in navigator && window.matchMedia('(pointer: coarse)').matches) {
      try {
        await navigator.share({ text, url });
        return sent();
      } catch (e) {
        if (e instanceof DOMException && e.name === 'AbortError') return; // เจ้าของปิดหน้าต่างแชร์เอง
      }
    }
    try {
      await navigator.clipboard.writeText(`${text}\n${url}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 4000);
    } catch {
      setByHand(true);
    }
    sent();
  };
  return (
    <>
      <button className={`${pill} active:brightness-95 ${linkSent ? 'bg-mint' : 'bg-panel'}`} aria-label={`ส่งลิงก์ ${name}${linkSent ? ' อีกครั้ง' : ''}`} onClick={() => void send()}><Icon name={linkSent ? 'check' : 'link'} className="size-5" />{linkSent ? 'ลิงก์' : 'ส่งลิงก์'}</button>
      <span role="status" className="order-last basis-full px-1 text-sm font-semibold empty:hidden">{copied && (isTrial() ? 'คัดลอกแล้ว แต่นี่คือเครื่องทดลอง ลูกค้าจะเปิดลิงก์ไม่ได้' : 'คัดลอกแล้ว วางในแชตของลูกค้าได้เลย')}</span>
      {byHand && (
        <Dialog title={`ลิงก์ของ ${name}`} onClose={() => setByHand(false)}>
          <p className="mb-2">คัดลอกอัตโนมัติไม่ได้ กดค้างที่ลิงก์เพื่อคัดลอก</p>
          <p className="rounded-2xl bg-panel p-4 break-all select-all">{url}</p>
        </Dialog>
      )}
    </>
  );
}
