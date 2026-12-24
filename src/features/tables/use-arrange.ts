import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CatalogRow } from '../../domain/api';
import type { Spot } from '../../domain/floor';
import { newTable, type ShopTable, tableLabel } from '../../domain/table';
import { saveRow } from '../menu/save';

type Edits = Record<string, ShopTable | null>;
const without = (edits: Edits, id: string, only?: ShopTable | null): Edits =>
  only !== undefined && edits[id] !== only ? edits : Object.fromEntries(Object.entries(edits).filter(([k]) => k !== id));

/** แก้โต๊ะแล้วเห็นทันทีและบันทึกให้เอง ถ้าบันทึกไม่ได้ภาพกลับเป็นของเดิมพร้อมบอกเหตุผล */
export function useArrange(known: ShopTable[]) {
  /** สิ่งที่แก้แล้วแต่ข้อมูลร้านยังไม่ตามมา null คือลบ */
  const [edits, setEdits] = useState<Edits>({});
  const [moved, setMoved] = useState<Map<string, Spot> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const waiting = useRef<{ table: ShopTable; problem: string | null } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const queue = useRef(Promise.resolve());

  const tables = useMemo(() => {
    const added = Object.values(edits).filter((t): t is ShopTable => !!t && !known.some((k) => k.id === t.id));
    return [...known, ...added]
      .filter((t) => edits[t.id] !== null)
      .map((t) => ({ ...t, ...edits[t.id], x: t.x, z: t.z, ...moved?.get(t.id) }))
      .sort((a, b) => a.sort - b.sort);
  }, [known, edits, moved]);

  /** ส่งทีละอย่างตามลำดับที่แก้ */
  const send = useCallback((row: CatalogRow, settle: (ok: boolean) => void) => {
    queue.current = queue.current.then(async () => {
      const failed = await saveRow(row);
      if (failed) { setError(failed); settle(false); }
      else setTimeout(() => settle(true), 300); // รอให้ข้อมูลร้านชุดใหม่ขึ้นจอก่อน ภาพจะได้ไม่กะพริบ
    });
  }, []);
  const flush = useCallback(() => {
    clearTimeout(timer.current);
    const next = waiting.current;
    if (!next) return;
    if (next.problem) return setError(next.problem);
    waiting.current = null;
    send({ entity: 'table', row: { ...next.table, name: next.table.name.trim() } }, () => setEdits((e) => without(e, next.table.id, next.table)));
  }, [send]);
  useEffect(() => flush, [flush]); // เปลี่ยนแท็บทันทีหลังแก้ก็ยังบันทึก

  const put = (table: ShopTable) => { setEdits((e) => ({ ...e, [table.id]: table })); setError(null); };
  const change = (table: ShopTable) => {
    const name = table.name.trim();
    const problem = !name ? 'ใส่ชื่อหรือเลขโต๊ะ' : tables.some((t) => t.id !== table.id && t.name === name) ? `มี${tableLabel({ name })} อยู่แล้ว` : null;
    put(table);
    waiting.current = { table, problem };
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, 500);
  };
  /** เรียกก่อนไปโต๊ะอื่น ชื่อที่ใช้ไม่ได้กลับเป็นชื่อเดิม */
  const leave = () => {
    flush();
    const stuck = waiting.current;
    waiting.current = null;
    if (stuck) setEdits((e) => without(e, stuck.table.id));
    setError(null);
  };
  const addTable = (): string => {
    const table = newTable(tables, crypto.randomUUID());
    put(table);
    send({ entity: 'table', row: table }, () => setEdits((e) => without(e, table.id, table)));
    return table.id;
  };
  const remove = (table: ShopTable) => {
    clearTimeout(timer.current);
    waiting.current = null;
    setError(null);
    setEdits((e) => ({ ...e, [table.id]: null }));
    const row = known.find((t) => t.id === table.id) ?? table;
    send({ entity: 'table', row: { ...row, archived: true } }, () => setEdits((e) => without(e, table.id)));
  };
  const move = (spots: Map<string, Spot>) => {
    setMoved(spots);
    setError(null);
    send({ entity: 'tableLayout', row: { spots: [...spots].map(([id, s]) => ({ id, ...s })) } }, () => setMoved((m) => (m === spots ? null : m)));
  };
  return { tables, error, change, leave, addTable, remove, move };
}
