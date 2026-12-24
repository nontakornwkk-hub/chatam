import { useState } from 'react';
import { trackPath } from '../../domain/delivery';
import { Dialog } from '../../ui/Dialog';
import { Icon } from '../../ui/Icon';
import { isTrial } from '../../ui/trial';

type Props = { code: string; name: string; depart: string };

/** มือถือเปิดหน้าต่างแชร์ของเครื่องให้เลือกแชต คอมพิวเตอร์คัดลอกข้อความไปวางเอง */
export function SendLink({ code, name, depart }: Props) {
  const [copied, setCopied] = useState(false);
  const [byHand, setByHand] = useState(false);
  const url = window.location.origin + trackPath(code);
  const text = `ดูสถานะการส่งบิล ${name} รอบ ${depart} ได้ที่ลิงก์นี้`;
  const send = async () => {
    if ('share' in navigator && window.matchMedia('(pointer: coarse)').matches) {
      try {
        return await navigator.share({ text, url });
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
  };
  return (
    <>
      <button className="btn-soft basis-[45%] grow px-2 whitespace-nowrap" aria-label={`ส่งลิงก์ ${name}`} onClick={() => void send()}><Icon name={copied ? 'check' : 'link'} className="size-5" />ส่งลิงก์</button>
      <span role="status" className="order-last basis-full text-center text-sm font-semibold empty:hidden">{copied && (isTrial() ? 'คัดลอกแล้ว แต่นี่คือเครื่องทดลอง ลูกค้าจะเปิดลิงก์ไม่ได้' : 'คัดลอกแล้ว วางในแชตของลูกค้าได้เลย')}</span>
      {byHand && (
        <Dialog title={`ลิงก์ของ ${name}`} onClose={() => setByHand(false)}>
          <p className="mb-2">คัดลอกอัตโนมัติไม่ได้ กดค้างที่ลิงก์เพื่อคัดลอก</p>
          <p className="rounded-2xl bg-panel p-4 break-all select-all">{url}</p>
        </Dialog>
      )}
    </>
  );
}
