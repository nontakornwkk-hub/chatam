import { type ShopTable, TABLE_KINDS, type TableKind, withKind } from '../../domain/table';
import { Icon } from '../../ui/Icon';
import type { Thumbs } from './scene';

export function TableEditor({ table, thumbs, onChange }: { table: ShopTable; thumbs: Thumbs | null; onChange: (t: ShopTable) => void }) {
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
