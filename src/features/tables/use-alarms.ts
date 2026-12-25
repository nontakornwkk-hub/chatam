import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useRef } from 'react';
import { dueLevel } from '../../domain/order';

import { useCatalog } from '../../local/catalog';
import { db } from '../../local/db';
import { useNow } from '../../ui/use-now';
import { chime, readSound } from './chime';

const REPEAT_MS = 30_000;
/** ออเดอร์ใหม่หรือคำขอจากโต๊ะ urgent คือมีสลิปให้เช็ก */
type Call = { id: string; at: string; urgent: boolean };

/** เสียงเตือนของทุกแท็บ handling คือกำลังเปิดดูอยู่ ไม่ต้องเตือนซ้ำ */
export function useAlarms(calls: Call[], handling: boolean) {
  const heard = useRef(new Set<string>());
  useEffect(() => {
    const fresh = calls.filter((c) => !heard.current.has(c.id));
    if (fresh.length > 0) chime(fresh.some((c) => c.urgent) ? 'claim' : 'cash');
    heard.current = new Set(calls.map((c) => c.id));
  }, [calls]);

  const newest = [...calls].sort((a, b) => a.at.localeCompare(b.at)).at(-1);
  const alarm = newest && !handling ? (newest.urgent ? 'claim' : 'cash') : null;
  useEffect(() => {
    if (!alarm) return;
    const timer = setInterval(() => { if (readSound().repeat) chime(alarm); }, REPEAT_MS);
    return () => clearInterval(timer);
  }, [alarm]);

  const settings = useCatalog()?.settings;
  const queue = useLiveQuery(() => db.orders.where('status').equals('waiting').toArray());
  const now = useNow();
  const late = settings && queue ? queue.filter((o) => dueLevel(o, now, settings.warnMin, settings.lateMin, settings.dayCutoff) === 'late').map((o) => o.id).sort().join() : null;
  const known = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (late === null) return;
    const ids = late ? late.split(',') : [];
    // เปิดแอปมาเจอบิลที่ช้าอยู่แล้ว สีแดงในคิวบอกพอ
    if (known.current && ids.some((id) => !known.current!.has(id))) chime('late');
    known.current = new Set([...(known.current ?? []), ...ids]);
  }, [late]);
}
