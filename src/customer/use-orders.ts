import { useCallback, useEffect, useState } from 'react';
import { type CustomerOrder, isActive } from '../domain/table-order';
import { shopCall } from './api';

const KEY = 'chatam-my-orders';
/** ออเดอร์ล่วงหน้าอาจเป็นของพรุ่งนี้ จึงจำไว้นานกว่าที่โต๊ะแสดง */
const KEEP_MS = 72 * 3600_000;
const TABLE_MS = 12 * 3600_000;
const POLL_MS = 5000;
type Saved = { id: string; at: number };

function load(): Saved[] {
  try {
    return (JSON.parse(localStorage.getItem(KEY) ?? '[]') as Saved[]).filter((s) => Date.now() - s.at < KEEP_MS).slice(-20);
  } catch {
    return [];
  }
}

/** ออเดอร์ที่ส่งจากมือถือเครื่องนี้ จำไว้ข้ามการปิดหน้า และถามสถานะจนกว่าจะเสร็จ */
export function useOrders() {
  const [saved, setSaved] = useState(load);
  const [orders, setOrders] = useState<CustomerOrder[]>([]);

  /** จำก่อนส่ง ถ้าเน็ตหลุดตอนรอคำตอบ ออเดอร์ที่ร้านได้รับไปแล้วจะยังขึ้น */
  const remember = useCallback((id: string) => {
    const next = [...load().filter((s) => s.id !== id), { id, at: Date.now() }];
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* โหมดส่วนตัวบางเครื่องเก็บไม่ได้ ใช้ในหน้านี้ต่อไป */ }
    setSaved(next);
  }, []);
  const refresh = useCallback(async () => {
    if (saved.length === 0) return;
    setOrders(await shopCall<CustomerOrder[]>('orders', { ids: saved.map((s) => s.id) }));
  }, [saved]);

  // ออเดอร์ที่จบแล้วไม่ถามซ้ำ ยกเว้นตอนเปิดหน้าหรือกลับมาที่หน้านี้
  const waiting = orders.length < saved.length || orders.some(isActive);
  useEffect(() => {
    const look = () => { if (!document.hidden) void refresh().catch(() => {}); };
    look();
    document.addEventListener('visibilitychange', look);
    return () => document.removeEventListener('visibilitychange', look);
  }, [refresh]);
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => { if (!document.hidden) void refresh().catch(() => {}); }, POLL_MS);
    return () => clearInterval(timer);
  }, [waiting, refresh]);

  /** คนต่อไปที่นั่งโต๊ะนี้ด้วยเครื่องเดิมต้องไม่เห็นบิลเมื่อวาน */
  const recent = useCallback(() => load().filter((s) => Date.now() - s.at < TABLE_MS).map((s) => s.id), []);
  return { orders, remember, refresh, recent };
}
