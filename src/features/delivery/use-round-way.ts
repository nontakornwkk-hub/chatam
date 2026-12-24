import { useEffect, useMemo, useRef, useState } from 'react';
import { getBackend } from '../../backend';
import type { Round, Spot } from '../../domain/delivery';
import { type Leg, type Path, roughLeft, routeLeft } from '../../domain/route';

const SETTLE_MS = 500;
const GAP_MS = 30_000;
const RETRY_MS = 60_000;
const OFF_M = 150;
/** สลับแท็บกลับมาไม่ต้องขอทางเดิมซ้ำ */
const KEEP = 20;
const kept = new Map<string, Leg[]>();

/** ทางผ่านทุกบ้านตามลำดับ ขอใหม่เมื่อจุดเปลี่ยนหรือออกนอกทาง moving คือ from เป็นตำแหน่งที่กำลังวิ่ง null คือไม่มีเส้นทาง */
export function useRoundWay(from: Spot | null, homes: Spot[], moving: boolean): Leg[] | null {
  const key = JSON.stringify([homes, moving ? null : from]);
  const [made, setMade] = useState<{ key: string; legs: Leg[] } | null>(null);
  const known = moving ? undefined : kept.get(key);
  const [tries, setTries] = useState(0);
  const now = useRef({ from, homes });
  const asked = useRef({ key: '', at: 0 });
  useEffect(() => { now.current = { from, homes }; });
  const legs = made?.key === key ? made.legs : known ?? null;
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
      if (got && !moving) {
        kept.set(key, got);
        if (kept.size > KEEP) kept.delete(kept.keys().next().value!);
      }
      if (gone) return;
      if (got) setMade({ key, legs: got });
      else setTries((n) => n + 1);
    }, wait);
    return () => { gone = true; clearTimeout(timer); };
  }, [key, has, missing, stray, tries, moving]);
  if (!legs || !first) return legs;
  // ออกนอกทางแล้ว จุดเลี้ยวเดิมใช้ไม่ได้
  const turns = stray ? [] : (legs[0]!.turns ?? []).filter((t) => t.at > first.passed).map((t) => ({ ...t, at: t.at - first.passed }));
  return [{ path: first.path, seconds: first.seconds, meters: first.meters, turns }, ...legs.slice(1)];
}

export type RoundRoute = { /** จุดเริ่มของทางที่เหลือ */ from: Spot | null; homes: Spot[]; legs: Leg[] | null; paths: Path[]; /** คิดจากเส้นตรง */ rough: boolean; /** หนึ่งช่วงต่อบ้านที่ยังไม่ส่งและมีหมุด */ parts: Leg[] };

/** ทางที่เหลือของรอบ ไม่ใส่รอบคือยังไม่ต้องใช้ */
export function useRoundRoute(round: Round | undefined, me: Spot | null, shop: Spot | null): RoundRoute {
  const stops = round?.state === 'back' ? [] : round?.stops ?? [];
  // ไม่รู้ตำแหน่งตัวเอง ให้นับจากบ้านที่ส่งล่าสุดหรือร้าน
  const last = stops.filter((s) => s.delivery.settledAt && s.delivery.pin).sort((a, b) => b.delivery.settledAt!.localeCompare(a.delivery.settledAt!))[0]?.delivery.pin;
  const from = me ?? last ?? shop;
  const homes = stops.flatMap((s) => (s.delivery.status === 'pending' && s.delivery.pin ? [s.delivery.pin] : []));
  const legs = useRoundWay(from, homes, me !== null);
  const paths = useMemo(() => legs?.map((l) => l.path) ?? [], [legs]);
  return { from, homes, legs, paths, rough: legs === null, parts: legs ?? (from ? homes.map((h, i) => roughLeft(i ? homes[i - 1]! : from, h)) : []) };
}
