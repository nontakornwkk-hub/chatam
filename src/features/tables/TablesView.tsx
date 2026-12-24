import { useMemo, useState } from 'react';
import { MAX_TABLES, newTable, type OrderTable, type ShopTable, TABLE_KINDS, type TableKind, tableLabel, withKind } from '../../domain/table';
import type { Catalog } from '../../domain/api';
import { Dialog } from '../../ui/Dialog';
import { Icon } from '../../ui/Icon';
import { saveRow } from '../menu/save';
import type { Thumbs, View } from './scene';
import { Stage, TableButtons } from './Stage';
import { useFood } from './use-food';

type Props = {
  catalog: Catalog;
  onClose: () => void;
  /** เลือกโต๊ะให้บิล ถ้าไม่มีคือเปิดมาจัดโต๊ะอย่างเดียว */
  pick?: { title: string; current: OrderTable | null; onPick: (table: OrderTable | null) => void };
};

const same = (a: ShopTable, b: ShopTable | undefined) => !!b && a.name === b.name && a.kind === b.kind && a.seats === b.seats;

/** ภาพร้านเต็มจอ ทุกอย่างที่ทำบนภาพได้มีปุ่มในแผงด้วย เครื่องที่แสดง 3 มิติไม่ได้จึงใช้ได้ครบ */
export function TablesView({ catalog, onClose, pick }: Props) {
  const food = useFood(catalog);
  const [editing, setEditing] = useState(!pick);
  const [selected, setSelected] = useState<string | null>(pick?.current?.id ?? null);
  /** สิ่งที่แก้ในหน้านี้ null คือลบแล้ว */
  const [edits, setEdits] = useState<Record<string, ShopTable | null>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [thumbs, setThumbs] = useState<Thumbs | null>(null);

  const tables = useMemo(() => {
    const known = catalog.tables ?? [];
    const added = Object.values(edits).filter((t): t is ShopTable => !!t && !known.some((k) => k.id === t.id));
    return [...known.flatMap((t) => (edits[t.id] === null ? [] : [edits[t.id] ?? t])), ...added].sort((a, b) => a.sort - b.sort);
  }, [catalog.tables, edits]);
  const table = tables.find((t) => t.id === selected);
  const saved = catalog.tables?.find((t) => t.id === selected);

  const change = (next: ShopTable) => { setEdits((e) => ({ ...e, [next.id]: next })); setError(null); setDeleting(false); };
  /** บันทึกโต๊ะที่กำลังแก้ก่อนไปทำอย่างอื่น ถ้าไม่สำเร็จให้อยู่ที่เดิม */
  const commit = async (): Promise<boolean> => {
    if (busy) return false;
    if (!editing || !table || same(table, saved)) return true;
    const name = table.name.trim();
    if (!name) { setError('ใส่ชื่อหรือเลขโต๊ะ'); return false; }
    if (tables.some((t) => t !== table && t.name === name)) { setError(`มี${tableLabel({ name })} อยู่แล้ว`); return false; }
    setBusy(true);
    const row = { ...table, name };
    const failed = await saveRow({ entity: 'table', row });
    setBusy(false);
    setError(failed);
    if (!failed) setEdits((e) => ({ ...e, [row.id]: row }));
    return !failed;
  };
  const go = async (id: string | null) => { if (await commit()) { setSelected(id); setError(null); setDeleting(false); } };
  const leave = async () => { if (await commit()) onClose(); };
  const discard = () => {
    setEdits((e) => Object.fromEntries(Object.entries(e).filter(([id]) => id !== selected)));
    setSelected(null);
    setError(null);
  };
  const addTable = async () => {
    if (!(await commit())) return;
    const t = newTable(tables, crypto.randomUUID());
    change(t);
    setSelected(t.id);
  };
  const remove = async (t: ShopTable) => {
    if (saved) {
      setBusy(true);
      const failed = await saveRow({ entity: 'table', row: { ...saved, archived: true } });
      setBusy(false);
      if (failed) return setError(failed);
    }
    setEdits((e) => ({ ...e, [t.id]: null }));
    setSelected(null);
    setDeleting(false);
  };
  const tap = (id: string | null) => {
    if (busy) return;
    if (editing) return void go(id === selected ? null : id);
    const t = tables.find((x) => x.id === id);
    if (t) pick?.onPick({ id: t.id, name: t.name });
  };

  const view = useMemo((): View => ({ tables, selected, food }), [tables, selected, food]);
  const title = editing ? 'จัดโต๊ะ' : pick!.title;

  return (
    <Dialog title={title} full onClose={() => void leave()}>
      <div className="flex h-full gap-3 max-md:flex-col">
        <Stage view={view} onTap={tap} onThumbs={setThumbs} />
        <section aria-label={title} className="side-panel side-width flex min-h-0 shrink-0 flex-col rounded-[2rem] max-md:max-h-[52dvh] max-md:w-full">
          <header className="flex min-h-16 items-center justify-between gap-3 bg-brand px-5 py-2 lg:min-h-20">
            <div className="min-w-0 leading-snug">
              <h2 className="truncate text-xl font-semibold lg:text-2xl">{editing && table ? `จัด${tableLabel(table)}` : title}</h2>
              <p>{editing ? (table ? `${TABLE_KINDS[table.kind].name} · ${table.seats} ที่นั่ง` : tables.length > 0 ? 'แตะโต๊ะที่จะแก้' : 'ยังไม่มีโต๊ะ') : 'แตะโต๊ะที่ลูกค้านั่ง'}</p>
            </div>
            <button className="grid size-12 shrink-0 place-items-center rounded-full bg-ink text-white" aria-label="ปิด" disabled={busy} onClick={() => void leave()}><Icon name="close" className="size-5" /></button>
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto p-4">
            {editing && table ? (
              <Editor table={table} thumbs={thumbs} onChange={change} />
            ) : (
              <TableButtons view={view} pressed={!editing} onTap={tap} />
            )}
          </div>
          <footer className="m-3 mt-0 space-y-3 rounded-[1.6rem] bg-brand-soft p-3">
            {editing && table && (
              <div className="flex items-center justify-between">
                <span className="pl-1 font-semibold">ที่นั่ง</span>
                <div className="flex items-center gap-1 rounded-full bg-white p-1">
                  <button className="grid size-12 place-items-center rounded-full bg-ink text-white disabled:bg-stone-200 disabled:text-stone-500" aria-label="ลดที่นั่ง" disabled={busy || table.seats <= 1} onClick={() => change({ ...table, seats: table.seats - 1 })}><Icon name="minus" className="size-5" /></button>
                  <span data-testid="seats" className="min-w-10 text-center text-xl font-bold tabular-nums">{table.seats}</span>
                  <button className="grid size-12 place-items-center rounded-full bg-ink text-white disabled:bg-stone-200 disabled:text-stone-500" aria-label="เพิ่มที่นั่ง" disabled={busy || table.seats >= TABLE_KINDS[table.kind].max} onClick={() => change({ ...table, seats: table.seats + 1 })}><Icon name="plus" className="size-5" /></button>
                </div>
              </div>
            )}
            {error && <p role="alert" className="rounded-2xl bg-red-100 p-3 font-semibold text-red-900">{error}</p>}
            {editing && table && food.has(table.id) && <p className="text-sm text-stone-600">โต๊ะนี้มีออเดอร์ที่ยังทำไม่เสร็จ จึงยังลบไม่ได้</p>}
            <div className="flex gap-2">
              {!editing ? (
                <>
                  <button className="btn-soft min-h-14 flex-1 px-2" onClick={() => pick!.onPick(null)}>ไม่ระบุโต๊ะ</button>
                  <button className="btn-dark min-h-14 flex-1 px-2" onClick={() => { setEditing(true); setSelected(null); }}>จัดโต๊ะ</button>
                </>
              ) : table ? (
                <>
                  {error ? <button className="btn-soft min-h-14 flex-1 px-2" disabled={busy} onClick={discard}>ทิ้งการแก้ไข</button>
                    : <button className={`${deleting ? 'btn-danger' : 'btn-soft text-red-700'} min-h-14 flex-1 px-2`} disabled={busy || food.has(table.id)} onClick={() => (deleting ? void remove(table) : setDeleting(true))}>{deleting ? 'ยืนยันลบ' : 'ลบโต๊ะ'}</button>}
                  <button className="btn-main min-h-14 flex-1 px-2" disabled={busy} onClick={() => void go(null)}>บันทึก</button>
                </>
              ) : (
                <>
                  <button className="btn-dark min-h-14 flex-1 px-2" disabled={busy || tables.length >= MAX_TABLES} onClick={() => void addTable()}><Icon name="plus" className="size-5" />เพิ่มโต๊ะ</button>
                  <button className="btn-main min-h-14 flex-1 px-2" onClick={() => { if (pick && tables.length > 0) { setEditing(false); setSelected(pick.current?.id ?? null); } else onClose(); }}>จัดเสร็จแล้ว</button>
                </>
              )}
            </div>
          </footer>
        </section>
      </div>
    </Dialog>
  );
}

function Editor({ table, thumbs, onChange }: { table: ShopTable; thumbs: Thumbs | null; onChange: (t: ShopTable) => void }) {
  return (
    <div className="space-y-4">
      <label className="flex items-center gap-3"><span className="shrink-0 font-semibold">ชื่อหรือเลขโต๊ะ</span>
        <input className="field min-w-0" value={table.name} maxLength={12} onChange={(e) => onChange({ ...table, name: e.target.value })} />
      </label>
      <div role="group" aria-label="แบบโต๊ะ" className="gap-2 max-md:flex max-md:overflow-x-auto md:grid md:grid-cols-2">
        {(Object.keys(TABLE_KINDS) as TableKind[]).map((kind) => (
          <button key={kind} aria-pressed={kind === table.kind} onClick={() => onChange(withKind(table, kind))}
            className="min-h-14 rounded-[1.25rem] border-2 border-transparent bg-brand-soft px-2 pt-1 pb-2 leading-snug -outline-offset-2 active:bg-brand-tint aria-pressed:border-ink aria-pressed:bg-brand-tint max-md:w-32 max-md:shrink-0">
            {thumbs && <img src={thumbs[kind]} alt="" className="aspect-4/3 w-full object-contain max-md:h-16" />}
            <span className="flex items-center justify-center gap-1 font-semibold">{kind === table.kind && <Icon name="check" className="size-4" />}{TABLE_KINDS[kind].name}</span>
            <span className="block text-sm text-stone-600">ไม่เกิน {TABLE_KINDS[kind].max} ที่</span>
          </button>
        ))}
      </div>
    </div>
  );
}
