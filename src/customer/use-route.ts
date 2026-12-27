import { useCallback, useEffect, useState } from 'react';
import { OPENS, type Opens } from '../domain/line-menu';

const PAGES = ['home', 'table', 'menu', 'item', 'cart', 'orders', 'points', 'account'] as const;
export type Page = (typeof PAGES)[number];
export type Route = { page: Page; item?: string; /** รายการในตะกร้าที่กำลังแก้ */ line?: string };
type Saved = Route & { depth: number };

/** ปุ่มในเมนู LINE เปิดหน้าย่อยผ่านลิงก์ อ่านครั้งเดียวแล้วเอาออก โหลดซ้ำจึงไม่เด้งกลับมา */
export function takeOpen(): Opens | null {
  const open = new URLSearchParams(window.location.search).get('open');
  if (open !== null) window.history.replaceState(null, '', window.location.pathname);
  return OPENS.find((p) => p === open) ?? null;
}

const read = (first: Page): Saved => {
  const s = window.history.state as Saved | null;
  if (!s?.page) return { page: first, depth: 0 };
  // หน้าที่เปิดค้างไว้ก่อนอัปเดตอาจอยู่ในหน้าที่ไม่มีแล้ว
  return PAGES.includes(s.page) ? s : { page: 'cart', depth: s.depth };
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
