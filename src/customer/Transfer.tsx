import { toDataURL } from 'qrcode';
import { useEffect, useId, useState } from 'react';
import { MAX_SLIP_BYTES } from '../domain/shop';
import type { Satang } from '../domain/money';
import { shrinkPhoto } from '../features/menu/photo';
import { Icon } from '../ui/Icon';
import { Price, Problem } from './ui';

export type Slip = { name: string; data: string; preview: string };
const SIDE = 1600;

async function readSlip(file: File): Promise<Slip> {
  // วาดรูปใหม่ในเครื่อง ไฟล์จึงเล็กลงและไม่มีข้อมูลตำแหน่งติดไป
  const small = await shrinkPhoto(file, SIDE, MAX_SLIP_BYTES);
  const preview = await new Promise<string>((done, fail) => {
    const r = new FileReader();
    r.onload = () => done(r.result as string);
    r.onerror = () => fail(new Error('READ'));
    r.readAsDataURL(small);
  });
  return { name: file.name, preview, data: preview.slice(preview.indexOf(',') + 1) };
}

/** ลูกค้าใช้เครื่องเดียวกันทั้งดู QR และโอน จึงต้องบันทึกรูปไปเปิดในแอปธนาคาร */
export function Transfer({ total, payload, shopName, slip, disabled, inputId: fixed, onSave, onSlip }: { inputId?: string; /** ลูกค้าบันทึก QR ไปโอนแล้ว */ onSave?: () => void; total: Satang; payload: string; shopName: string; slip: Slip | null; disabled?: boolean; onSlip: (s: Slip | null) => void }) {
  const [src, setSrc] = useState<string>();
  const [problem, setProblem] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const own = useId();
  const inputId = fixed ?? own;
  useEffect(() => { let on = true; void toDataURL(payload, { width: 720, margin: 2 }).then((s) => { if (on) setSrc(s); }); return () => { on = false; }; }, [payload]);
  const pick = async (file: File | undefined) => {
    if (!file) return;
    setProblem(null);
    setReading(true);
    try { onSlip(await readSlip(file)); } catch { setProblem('เปิดรูปนี้ไม่ได้ เลือกรูปสลิปแบบ JPG หรือ PNG'); }
    setReading(false);
  };
  return (
    <div className="space-y-3 rounded-[1.5rem] bg-white p-3.5">
      <div className="flex gap-3.5">
        {src ? <img src={src} alt="QR พร้อมเพย์ของร้าน" className="size-32 shrink-0 rounded-[1.1rem] border border-stone-200 max-[359px]:size-26" /> : <span className="size-32 shrink-0 rounded-[1.1rem] bg-panel" />}
        <div className="min-w-0 flex-1 self-center leading-snug">
          <p className="text-sm text-stone-600">โอนยอดสุทธิ</p>
          <p className="text-2xl font-bold"><Price v={total} /></p>
          <p className="text-sm wrap-break-word text-stone-700">{shopName} · พร้อมเพย์</p>
          {src && <a className="mt-2 inline-flex min-h-11 items-center gap-1.5 rounded-[1rem] bg-panel px-3 text-sm font-semibold active:bg-stone-200" href={src} onClick={onSave} download={`promptpay-${total / 100}.png`}><Icon name="download" className="size-4.5" />บันทึกรูป QR</a>}
        </div>
      </div>
      <label htmlFor={inputId} className={`relative flex min-h-16 cursor-pointer items-center gap-3 rounded-[1.25rem] border border-dashed p-2.5 has-focus-visible:outline-2 ${slip ? 'border-transparent bg-mint' : 'border-stone-500'}`}>
        <input id={inputId} type="file" accept="image/*" className="absolute inset-0 size-full cursor-pointer opacity-0" disabled={disabled || reading} onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ''; }} />
        {slip ? <img src={slip.preview} alt="" className="size-11 shrink-0 rounded-[0.8rem] object-cover" /> : <span className="grid size-11 shrink-0 place-items-center rounded-[0.8rem] bg-brand-tint"><Icon name="upload" className="size-5" /></span>}
        <span className="min-w-0 leading-snug"><span className="block font-semibold">{reading ? 'กำลังเปิดรูป…' : slip ? 'แนบสลิปแล้ว' : 'แนบสลิปการโอน'}</span><span className="block truncate text-sm text-stone-700">{slip ? 'แตะเพื่อเปลี่ยนรูป' : 'แตะเพื่อเลือกรูป JPG หรือ PNG'}</span></span>
      </label>
      {problem && <Problem>{problem}</Problem>}
      <p className="text-sm text-stone-600">บันทึกรูป QR แล้วเปิดแอปธนาคาร เลือกสแกนจากรูป เสร็จแล้วกลับมาแนบสลิปที่หน้านี้</p>
    </div>
  );
}
