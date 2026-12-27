import { useEffect } from 'react';

/** หน้าก่อนเข้าร้านไม่มีบิลค้าง จึงเปลี่ยนเป็นเวอร์ชันใหม่ได้เลย ในร้านให้เจ้าของกดอัปเดตเอง */
export function useFreshApp(outside: boolean) {
  useEffect(() => {
    if (!outside || !('serviceWorker' in navigator)) return;
    const { serviceWorker } = navigator;
    let gone = false;
    const reload = () => window.location.reload();
    void serviceWorker.getRegistration().then((r) => {
      if (gone || !r || !serviceWorker.controller) return;
      const swap = () => {
        if (gone || !r.waiting) return;
        serviceWorker.addEventListener('controllerchange', reload, { once: true });
        r.waiting.postMessage('UPDATE');
      };
      swap();
      r.addEventListener('updatefound', () => r.installing?.addEventListener('statechange', swap));
      r.update().catch(() => {}); // ไม่มีเน็ตก็ใช้รุ่นเดิมต่อ
    });
    return () => { gone = true; serviceWorker.removeEventListener('controllerchange', reload); };
  }, [outside]);
}
