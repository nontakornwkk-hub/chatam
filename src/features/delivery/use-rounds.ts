import { useLiveQuery } from 'dexie-react-hooks';
import type { Catalog } from '../../domain/api';
import { businessDay } from '../../domain/business-day';
import { type DeliveryRules, isClosed, NO_DELIVERY, type Round, roundBlock, roundsOf } from '../../domain/delivery';
import { db } from '../../local/db';
import { useNow } from '../../ui/use-now';

export type Rounds = { day: string; cutoff: string; now: Date; rules: DeliveryRules; rounds: Round[] };

/** รอบส่งของวันนี้ พร้อมบิลในแต่ละรอบ */
export function useRounds(catalog: Catalog): Rounds {
  const now = useNow();
  const orders = useLiveQuery(() => db.orders.toArray()) ?? [];
  const cutoff = catalog.settings.dayCutoff;
  const rules = catalog.settings.delivery ?? NO_DELIVERY;
  const day = businessDay(now, cutoff);
  return { day, cutoff, now, rules, rounds: roundsOf(day, rules, catalog.rounds ?? [], orders, cutoff) };
}

/** เลยเวลาปิดรับ แต่เจ้าของยังเลือกเองได้ */
export const closedOf = (r: Rounds, round: Round) => isClosed(round, r.day, r.rules.closeMin ?? 0, r.cutoff, r.now);
export const blockOf = (r: Rounds, round: Round) => roundBlock(round, r.day, r.rules.capacity, r.cutoff, r.now);
