import { useEffect, useRef, useState } from 'react';
import { getBackend } from '../../backend';
import type { Spot } from '../../domain/delivery';
import { type Leg, routeLeft } from '../../domain/route';

const SETTLE_MS = 500;
const GAP_MS = 30_000;
const RETRY_MS = 60_000;
const OFF_M = 150;

/** ทางผ่านทุกบ้านตามลำดับ ขอใหม่เมื่อจุดเปลี่ยนหรือออกนอกทาง moving คือ from เป็นตำแหน่งที่กำลังวิ่ง null คือไม่มีเส้นทาง */
export function useRoundWay(from: Spot | null, homes: Spot[], moving: boolean): Leg[] | null {
  const key = JSON.stringify([homes, moving ? null : from]);
  const [made, setMade] = useState<{ key: string; legs: Leg[] } | null>(null);
  const [tries, setTries] = useState(0);
  const now = useRef({ from, homes });
  const asked = useRef({ key: '', at: 0 });
  useEffect(() => { now.current = { from, homes }; });
  const legs = made?.key === key ? made.legs : null;
  const first = legs && from && moving ? routeLeft(legs[0]!.path, legs[0]!.seconds, from) : null;
  const stray = first !== null && first.off > OFF_M;
  const has = from !== null && homes.length > 0;
  const missing = legs === null;
  useEffect(() => {
    if (!has || (!missing && !stray)) return;
    let gone = false;
    const wait = asked.current.key === key ? Math.max(SETTLE_MS, asked.current.at + (missing ? RETRY_MS : GAP_MS) - Date.now()) : SETTLE_MS;
    const timer = setTimeout(async () => {
      asked.current = { key, at: Date.now() };
      const points = [now.current.from!, ...now.current.homes];
      const got = await getBackend().call<{ legs: Leg[] | null }>('round_way', { points }).then((r) => r.legs, () => null);
      if (gone) return;
      if (got) setMade({ key, legs: got });
      else setTries((n) => n + 1);
    }, wait);
    return () => { gone = true; clearTimeout(timer); };
  }, [key, has, missing, stray, tries]);
  if (!legs || !first) return legs;
  // ออกนอกทางแล้ว จุดเลี้ยวเดิมใช้ไม่ได้
  const turns = stray ? [] : (legs[0]!.turns ?? []).filter((t) => t.at > first.passed).map((t) => ({ ...t, at: t.at - first.passed }));
  return [{ path: first.path, seconds: first.seconds, meters: first.meters, turns }, ...legs.slice(1)];
}
