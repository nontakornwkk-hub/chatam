import { toDataURL } from 'qrcode';
import { lazy, Suspense, useEffect, useState } from 'react';
import { getBackend } from '../../backend';
import type { MapSettings, RiderStatus } from '../../domain/delivery';
import { Dialog } from '../../ui/Dialog';
import { Icon } from '../../ui/Icon';
import { isTrial } from '../../ui/trial';
import { saveMap } from './actions';
import { clock } from './StopCard';
import { isPhone, TRACCAR, useRider } from './use-rider';

const PinPicker = lazy(() => import('../../map/PinPicker').then((m) => ({ default: m.PinPicker })));

/** ส่งทุก 10 วินาทีตอนวิ่ง และทุก 60 วินาทีตอนจอด */
const setupLink = (key: string) => `${TRACCAR}config?${new URLSearchParams({
  url: `${window.location.origin}/api/shop/gps/${key}`, id: 'rider', accuracy: 'highest', distance: '0', interval: '10',
  angle: '0', heartbeat: '60', buffer: 'true', wakelock: 'true', stop_detection: 'false',
})}`;

/** ตั้งครั้งเดียว: แผนที่ ตำแหน่งร้าน และมือถือที่ใช้ส่งตำแหน่ง */
export function MapDialog({ map, onClose }: { map: MapSettings; onClose: () => void }) {
  const [picking, setPicking] = useState(false);
  return (
    <Dialog title="แผนที่ติดตาม" onClose={onClose}>
      <div className="space-y-5">
        <section className="flex items-center justify-between gap-3">
          <div><h3 className="font-semibold">ตำแหน่งร้าน</h3><p className="text-sm text-stone-600">{map.shop ? 'ตั้งแล้ว' : 'แผนที่ของลูกค้าจะเริ่มใกล้ร้าน'}</p></div>
          <button className="btn-soft shrink-0" onClick={() => setPicking(true)}><Icon name={map.shop ? 'check' : 'locate'} className="size-5" />{map.shop ? 'แก้ตำแหน่ง' : 'ตั้งตำแหน่ง'}</button>
        </section>
        <Phone />
      </div>
      {picking && <Suspense><PinPicker title="ตำแหน่งร้าน" confirm="บันทึกตำแหน่งร้าน" spot={map.shop} shop={null} onSave={(shop) => saveMap({ shop })} onClose={() => setPicking(false)} /></Suspense>}
    </Dialog>
  );
}

function Phone() {
  const [rider, setRider] = useRider();
  const [src, setSrc] = useState<string>();
  const [renewing, setRenewing] = useState(false);
  const [error, setError] = useState(false);
  const link = rider && setupLink(rider.key);
  const phone = isPhone();
  useEffect(() => { if (link && !phone) void toDataURL(link, { width: 640, margin: 1, errorCorrectionLevel: 'L' }).then(setSrc); }, [link, phone]);
  const renew = async () => {
    if (!renewing) return setRenewing(true);
    setRenewing(false);
    try { setRider(await getBackend().call<RiderStatus>('renew_rider_key')); setError(false); } catch { setError(true); }
  };
  return (
    <section aria-label="มือถือที่ใช้ส่ง" className="space-y-3 border-t border-stone-200 pt-4">
      <div><h3 className="font-semibold">มือถือที่ใช้ส่ง</h3><p role="status" className="text-sm text-stone-600">{!rider ? 'ต้องต่อเน็ตเพื่อดูส่วนนี้' : rider.seenAt ? `ได้รับสัญญาณล่าสุด ${clock(rider.seenAt)}` : 'ยังไม่เคยได้รับสัญญาณ'}</p></div>
      {isTrial() && <p className="rounded-2xl bg-amber-100 p-3 font-semibold text-amber-950">ตอนนี้ยังเป็นเครื่องทดลอง มือถือส่งตำแหน่งมาไม่ได้ ตั้งค่าหลังเปิดเว็บจริงแล้ว</p>}
      {link && (
        <>
          <ol className="list-decimal space-y-2 pl-5">
            <li>ลงแอป Traccar Client: <a className="font-semibold underline" href="https://play.google.com/store/apps/details?id=org.traccar.client" target="_blank" rel="noreferrer">Android</a> หรือ <a className="font-semibold underline" href="https://itunes.apple.com/app/traccar-client/id843156974" target="_blank" rel="noreferrer">iPhone</a></li>
            <li>{phone ? 'กดปุ่มนี้ แล้วกดตกลงในแอป' : 'ใช้กล้องมือถือสแกน QR นี้ แล้วกดตกลงในแอป'}</li>
            <li>ก่อนออกส่ง เปิด “ติดตามอย่างต่อเนื่อง” ในแอป กลับถึงร้านแล้วปิด</li>
          </ol>
          {phone ? <a className="btn-dark min-h-14 w-full" href={link}>ตั้งค่าเครื่องนี้</a> : src && <img src={src} alt="QR ตั้งค่ามือถือที่ใช้ส่ง" className="mx-auto w-full max-w-60" />}
          <p className="text-sm text-stone-600">ร้านเก็บแค่ตำแหน่งล่าสุดระหว่างออกส่ง และลบเมื่อกดกลับถึงร้าน ใช้มือถือทีละเครื่อง</p>
          <button className={`${renewing ? 'btn-danger' : 'btn-soft'} w-full`} onClick={() => void renew()}>{renewing ? 'ยืนยันตัดเครื่องเดิม' : 'เปลี่ยนมือถือ'}</button>
          {renewing && <p role="status" className="font-semibold text-red-800">เครื่องเดิมจะส่งตำแหน่งไม่ได้ ต้องตั้งค่าเครื่องใหม่</p>}
          {error && <p role="alert" className="font-semibold text-red-800">เปลี่ยนไม่ได้ เช็กเน็ตแล้วลองอีกครั้ง</p>}
        </>
      )}
    </section>
  );
}
