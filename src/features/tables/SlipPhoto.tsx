import { useState } from 'react';

/** สลิปเก็บไว้ 30 วัน บิลเก่ากว่านั้นไม่มีรูปแล้ว */
export function SlipPhoto({ id }: { id: string }) {
  const [gone, setGone] = useState(false);
  if (gone) return <p className="rounded-2xl bg-panel p-3 text-center text-stone-600">เปิดรูปสลิปไม่ได้</p>;
  const src = `/api/slips/${encodeURIComponent(id)}`;
  return <a href={src} target="_blank" rel="noreferrer" className="block rounded-2xl bg-panel p-2 text-center text-sm text-stone-600"><img src={src} alt="สลิปที่ลูกค้าแนบ" className="mx-auto max-h-56 rounded-xl" onError={() => setGone(true)} />แตะเพื่อดูรูปใหญ่</a>;
}
