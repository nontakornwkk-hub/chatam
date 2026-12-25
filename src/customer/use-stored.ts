import { useEffect, useState } from 'react';

/** ลูกค้าสลับไปแอปธนาคาร แล้วมือถืออาจโหลดหน้านี้ใหม่ สิ่งที่กรอกจึงต้องไม่หาย */
export function useStored<T>(key: string, first: T, store: () => Storage = () => sessionStorage) {
  const [value, setValue] = useState<T>(() => {
    try { return (JSON.parse(store().getItem(key) ?? 'null') as T | null) ?? first; } catch { return first; }
  });
  useEffect(() => { try { store().setItem(key, JSON.stringify(value)); } catch { /* เก็บไม่ได้ก็ยังสั่งได้ */ } });
  return [value, setValue] as const;
}
