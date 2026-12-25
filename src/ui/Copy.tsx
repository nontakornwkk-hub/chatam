import { useState } from 'react';
import { Icon } from './Icon';

/** ข้อความที่ต้องนำไปวางให้ตรงทุกตัว กดคัดลอกแทนการพิมพ์ */
export function Copy({ label, text }: { label: string; text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-dashed border-stone-400 bg-white py-2 pr-2 pl-4">
      <p className="min-w-0 flex-1"><span className="block text-sm text-stone-600">{label}</span><span className="block font-medium break-all select-all">{text}</span></p>
      <button type="button" className={`${copied ? 'btn bg-mint' : 'btn-dark'} shrink-0`} onClick={() => void navigator.clipboard.writeText(text).then(() => setCopied(true), () => {})}>{copied && <Icon name="check" className="size-5" />}{copied ? 'คัดลอกแล้ว' : 'คัดลอก'}</button>
    </div>
  );
}
