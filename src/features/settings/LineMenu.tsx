import { useEffect, useRef, useState } from 'react';
import { getBackend } from '../../backend';
import type { Settings } from '../../domain/api';
import { MENU_BAR, menuHasPoints, menuTiles } from '../../domain/line-menu';
import { Dialog } from '../../ui/Dialog';
import { Icon } from '../../ui/Icon';
import { saveAndRefresh } from '../menu/save';
import { drawMenu, menuJpeg } from './line-menu-image';

type Props = { settings: Settings; /** none คือยังไม่มีรหัสที่ใช้ได้ */ state: 'none' | 'checking' | 'ready'; /** ตัวทดลองในเครื่อง */ local: boolean; made: boolean; onChange: () => Promise<void> };
/** รูปที่เห็นคือรูปที่ส่งขึ้น LINE จริง */
export function LineMenu({ settings, state, local, made, onChange }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [drawn, setDrawn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const points = menuHasPoints(settings);
  const tiles = menuTiles(points);
  useEffect(() => {
    let here = true;
    void drawMenu(canvas.current!, menuTiles(points)).then(() => { if (here) setDrawn(true); }, () => { if (here) setMessage({ ok: false, text: 'วาดรูปเมนูไม่สำเร็จ โหลดหน้านี้ใหม่แล้วลองอีกครั้ง' }); });
    return () => { here = false; };
  }, [points]);
  const run = async (work: () => Promise<unknown>, done: string) => {
    setBusy(true);
    setMessage(null);
    const failed = await saveAndRefresh(work);
    if (!failed) await onChange();
    setMessage({ ok: !failed, text: failed ?? done });
    setBusy(false);
    setAsking(false);
  };
  const make = () => run(() => getBackend().call('save_line_menu', { tiles: tiles.length, image: menuJpeg(canvas.current!) }), 'ขึ้นใน LINE แล้ว ปิดแชทร้านแล้วเปิดใหม่เพื่อดู');
  return (
    <section aria-label="เมนูใต้แชท" className="card space-y-4 p-4 md:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0"><h2 className="text-xl font-semibold">เมนูใต้แชท</h2><p className="text-sm text-stone-600">ลูกค้ากดจากแชทร้านแล้วเปิดหน้านั้นเลย</p></div>
        <p role="status" aria-label="สถานะเมนูใต้แชท" className={`flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-sm font-semibold ${made ? 'bg-mint' : 'bg-white text-stone-700'}`}>{made && <Icon name="check" className="size-4" />}{made ? 'ใช้งานอยู่' : 'ยังไม่ได้สร้าง'}</p>
      </div>
      <div className="mx-auto max-w-lg overflow-hidden rounded-2xl bg-white">
        <canvas ref={canvas} role="img" aria-label={`ปุ่มในเมนู ${tiles.map((t) => t.label).join(' ')}`} className="block aspect-[2500/843] w-full" />
        <p aria-hidden className="flex items-center justify-center gap-1.5 py-2 text-sm">{MENU_BAR}<Icon name="down" className="size-4" /></p>
      </div>
      {!points && <p className="text-sm text-stone-700">ปุ่มแต้มสะสมจะขึ้นเมื่อเปิดระบบแต้มและใส่รหัส LINE Login แล้ว</p>}
      {message && <p role={message.ok ? 'status' : 'alert'} className={`rounded-2xl p-3 font-semibold ${message.ok ? 'bg-mint' : 'bg-red-100 text-red-900'}`}>{message.text}</p>}
      {state === 'checking' ? null : state === 'none' ? <p className="rounded-2xl bg-white p-4 font-medium">ใส่รหัสช่องแจ้งเตือนลูกค้าด้านล่างก่อน แล้วปุ่มสร้างจะขึ้นตรงนี้</p> : local ? <p className="rounded-2xl bg-white p-4 font-medium">หน้านี้เป็นตัวทดลองในเครื่อง สร้างเมนูได้จากเว็บร้านจริง</p> : (
        <div className="flex flex-wrap gap-2">
          <button type="button" className={`${made ? 'btn-soft' : 'btn-dark'} max-sm:flex-1`} disabled={busy || !drawn} onClick={() => void make()}>{busy ? 'กำลังส่ง…' : made ? 'สร้างใหม่' : 'สร้างเมนูใน LINE'}</button>
          {made && <button type="button" className="btn-soft text-red-700 max-sm:flex-1" disabled={busy} onClick={() => setAsking(true)}>เอาเมนูออก</button>}
        </div>
      )}
      {asking && (
        <Dialog title="เอาเมนูออกจาก LINE?" onClose={() => setAsking(false)}>
          <p className="mb-4">ลูกค้าจะไม่เห็นปุ่มใต้แชท สร้างใหม่ได้ตลอด</p>
          <div className="flex gap-2">
            <button className="btn-soft min-h-14 flex-1" onClick={() => setAsking(false)}>ไม่เอาออก</button>
            <button className="btn-danger min-h-14 flex-1" disabled={busy} onClick={() => void run(() => getBackend().call('remove_line_menu'), 'เอาเมนูออกจาก LINE แล้ว')}>เอาเมนูออก</button>
          </div>
        </Dialog>
      )}
    </section>
  );
}
