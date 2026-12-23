import { useEffect, useState } from 'react';
import { Dialog } from '../../ui/Dialog';

/** ลงทะเบียนตัวทำงานออฟไลน์ คืนเวอร์ชันใหม่ที่รอให้เจ้าของกดอัปเดต */
export function useAppUpdate(): ServiceWorker | null {
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null);
  useEffect(() => {
    if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
    let registration: ServiceWorkerRegistration | undefined;
    const look = () => {
      if (registration?.waiting && navigator.serviceWorker.controller) setWaiting(registration.waiting);
    };
    navigator.serviceWorker.register('/sw.js').then((r) => {
      registration = r;
      look();
      r.addEventListener('updatefound', () => r.installing?.addEventListener('statechange', look));
    }, console.error);
    const timer = setInterval(() => void registration?.update().catch(() => {}), 60 * 60000);
    return () => clearInterval(timer);
  }, []);
  return waiting;
}

export function UpdatePrompt({ waiting }: { waiting: ServiceWorker | null }) {
  const [asking, setAsking] = useState(false);
  if (!waiting) return null;
  const update = () => {
    navigator.serviceWorker.addEventListener('controllerchange', () => window.location.reload(), { once: true });
    waiting.postMessage('UPDATE');
  };
  return (
    <>
      <button className="btn-dark text-sm" onClick={() => setAsking(true)}>มีเวอร์ชันใหม่</button>
      {asking && (
        <Dialog title="อัปเดต ChaTam" onClose={() => setAsking(false)}>
          <p className="mb-4">แอปจะเปิดใหม่ รายการที่คีย์ค้างไว้โดยยังไม่จ่ายหรือพักบิลจะหาย บิลที่ขายแล้วไม่หาย</p>
          <button className="btn-main w-full" onClick={update}>อัปเดต</button>
        </Dialog>
      )}
    </>
  );
}
