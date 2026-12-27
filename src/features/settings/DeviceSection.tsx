import { useState } from 'react';
import { getBackend } from '../../backend';
import type { Catalog } from '../../domain/api';
import { signOutLocally } from '../../local/sign-out';
import { useSyncState } from '../../local/sync';
import { Dialog } from '../../ui/Dialog';
import { saveAndRefresh } from '../menu/save';
import { useOfflineReady } from '../shell/use-offline-ready';
import { Card } from './parts';

/** มีผลทันทีที่กด ไม่รอปุ่มบันทึก */
export function MainDevice({ catalog, deviceId }: { catalog: Catalog; deviceId: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const main = catalog.devices.find((d) => d.isMain);
  const claim = async () => {
    setBusy(true);
    setError(await saveAndRefresh(() => getBackend().call('set_main_device', { id: deviceId })));
    setBusy(false);
  };
  return (
    <Card title="เครื่องหลัก" detail="เฉพาะเครื่องหลักที่ขายได้ตอนไม่มีเน็ต">
      {main?.id === deviceId ? <OfflineState /> : (
        <>
          <p>เครื่องหลักตอนนี้คือ {main?.name ?? 'ยังไม่มี'} ก่อนเปลี่ยน ให้เครื่องหลักเดิมต่อเน็ตและส่งบิลให้ครบ</p>
          <button className="btn-soft w-full" disabled={busy} onClick={() => void claim()}>ตั้งเครื่องนี้เป็นเครื่องหลัก</button>
        </>
      )}
      {error && <p role="alert" className="rounded-2xl bg-red-100 p-3 font-semibold text-red-900">{error}</p>}
    </Card>
  );
}

/** บอกตามจริงว่าเครื่องนี้เก็บแอปไว้แล้วหรือยัง */
function OfflineState() {
  const ready = useOfflineReady();
  return (
    <p role="status" className={`rounded-2xl p-4 ${ready === 'ready' ? 'bg-mint' : ready === 'missing' ? 'bg-amber-100 text-amber-950' : 'bg-white'}`}>
      <strong>เครื่องนี้เป็นเครื่องหลัก</strong><br />
      {ready === 'ready' ? 'พร้อมขายเงินสดตอนไม่มีเน็ตแล้ว'
        : ready === 'missing' ? 'ยังขายตอนไม่มีเน็ตไม่ได้ ต่อเน็ตแล้วเปิดแอปใหม่ ถ้ายังไม่ได้ให้เปิดด้วย Chrome หรือ Safari' : 'กำลังเช็กว่าพร้อมขายตอนไม่มีเน็ตไหม…'}
    </p>
  );
}

export function SignOut() {
  const { online, pending, failed } = useSyncState();
  const [asking, setAsking] = useState(false);
  const unsent = pending + failed;
  const leave = async () => {
    await signOutLocally();
    await getBackend().signOut();
  };
  return (
    <section className="card p-4 md:p-5">
      <button className="btn-soft w-full text-red-700" disabled={!online} onClick={() => setAsking(true)}>ออกจากระบบ</button>
      {!online && <p className="mt-2 text-center text-stone-600">ต้องต่ออินเทอร์เน็ตก่อนออกจากระบบ</p>}
      {asking && (
        <Dialog title="ออกจากระบบเครื่องนี้" onClose={() => setAsking(false)}>
          <p className="mb-4">เครื่องนี้จะขายไม่ได้จนกว่าจะเข้าสู่ระบบอีกครั้ง</p>
          {unsent > 0 && <p role="alert" className="mb-4 rounded-2xl bg-amber-100 p-3 font-semibold">มี {unsent} รายการที่ยังไม่ส่ง รายการจะอยู่ในเครื่องนี้ และส่งต่อเมื่อเข้าสู่ระบบที่เครื่องนี้อีกครั้ง ระหว่างนั้นยอดขายจะไม่ครบ</p>}
          <div className="grid grid-cols-2 gap-2">
            <button className="btn-soft" onClick={() => setAsking(false)}>ยกเลิก</button>
            <button className="btn-danger" disabled={!online} onClick={() => void leave()}>ยืนยันออก</button>
          </div>
        </Dialog>
      )}
    </section>
  );
}
