import { useCallback, useEffect, useState } from 'react';

export type Page = 'home' | 'table' | 'menu' | 'item' | 'cart' | 'receive' | 'pay' | 'orders' | 'points' | 'account';
export type Route = { page: Page; item?: string; /** รายการในตะกร้าที่กำลังแก้ */ line?: string };
type Saved = Route & { depth: number };

const read = (first: Page): Saved => {
  const s = window.history.state as Saved | null;
  return s?.page ? s : { page: first, depth: 0 };
};

/** จำหน้าไว้ในประวัติของเบราว์เซอร์ ปุ่มย้อนกลับของมือถือจึงใช้ได้ทุกหน้า */
export function useRoute(first: Page) {
  const [route, setRoute] = useState<Saved>(() => read(first));
  useEffect(() => {
    const pop = () => setRoute(read(first));
    window.addEventListener('popstate', pop);
    return () => window.removeEventListener('popstate', pop);
  }, [first]);
  /** replace ใช้เมื่อย้อนกลับมาหน้านี้แล้วไม่มีความหมาย เช่น ตะกร้าที่สั่งไปแล้ว */
  const go = useCallback((page: Page, { item, line, replace }: { item?: string; line?: string; replace?: boolean } = {}) => {
    const next: Saved = { page, ...(item && { item }), ...(line && { line }), depth: read(first).depth + (replace ? 0 : 1) };
    window.history[replace ? 'replaceState' : 'pushState'](next, '');
    setRoute(next);
  }, [first]);
  const back = useCallback(() => {
    if (read(first).depth > 0) return window.history.back();
    const next: Saved = { page: first, depth: 0 };
    window.history.replaceState(next, '');
    setRoute(next);
  }, [first]);
  return { route, go, back };
}
