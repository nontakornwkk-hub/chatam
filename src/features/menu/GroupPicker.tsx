import type { Catalog, OptionGroup } from '../../domain/api';
import { formatBaht } from '../../domain/money';
import { Dialog } from '../../ui/Dialog';
import { Icon } from '../../ui/Icon';
import { limitText, optionsOf } from '../../domain/options';
import { GroupForm } from './GroupForm';

export type OpenGroup = 'pick' | 'new' | OptionGroup | null;
type Props = { catalog: Catalog; groupIds: string[]; onChange: (update: (ids: string[]) => string[]) => void; onOpen: (open: OpenGroup) => void };

/** ตัวเลือกที่สินค้านี้ใช้ แก้ เอาออก และเพิ่มได้จากในฟอร์มสินค้า */
export function GroupList({ catalog, groupIds, onChange, onOpen }: Props) {
  const used = groupIds.flatMap((id) => catalog.optionGroups.filter((g) => g.id === id));
  const hasUnused = catalog.optionGroups.some((g) => !groupIds.includes(g.id));
  return (
    <fieldset>
      <legend className="mb-2 font-semibold">ให้ลูกค้าเลือก</legend>
      {used.length > 0 && (
        <ul className="mb-2 divide-y divide-stone-200 rounded-2xl border border-stone-300">
          {used.map((g) => (
            <li key={g.id} className="flex items-center gap-1 py-2 pr-1 pl-4">
              <Summary catalog={catalog} group={g} />
              <button type="button" className="btn shrink-0 px-3 active:bg-brand-soft" aria-label={`แก้ไข ${g.name}`} onClick={() => onOpen(g)}><Icon name="edit" className="size-5" /></button>
              <button type="button" className="btn shrink-0 px-3 active:bg-stone-100" aria-label={`เอา ${g.name} ออก`} onClick={() => onChange((ids) => ids.filter((id) => id !== g.id))}><Icon name="close" className="size-5" /></button>
            </li>
          ))}
        </ul>
      )}
      <button type="button" className="btn min-h-14 w-full border border-dashed border-brand-press bg-brand-soft active:bg-brand-tint" onClick={() => onOpen(hasUnused ? 'pick' : 'new')}>
        <Icon name="plus" className="size-5" />เพิ่มตัวเลือก
      </button>
    </fieldset>
  );
}

/** ต้องอยู่นอกฟอร์มสินค้า ไม่อย่างนั้นการบันทึกและปุ่ม Esc ในนี้จะไปถึงฟอร์มสินค้าด้วย */
export function GroupDialogs({ catalog, product, groupIds, onChange, open, onOpen }: Props & { product: { id: string; name: string }; open: OpenGroup }) {
  const unused = catalog.optionGroups.filter((g) => !groupIds.includes(g.id));
  const close = () => onOpen(null);
  return (
    <>
      {open === 'pick' && (
        <Dialog title="เพิ่มตัวเลือก" onClose={close}>
          <button type="button" className="btn min-h-14 w-full border border-dashed border-brand-press bg-brand-soft active:bg-brand-tint" onClick={() => onOpen('new')}><Icon name="plus" className="size-5" />สร้างใหม่</button>
          <h3 className="mt-4 mb-1 font-semibold">มีอยู่แล้ว</h3>
          {unused.length === 0 && <p className="py-2 text-stone-600">เพิ่มครบทุกกลุ่มแล้ว</p>}
          <ul className="divide-y divide-stone-200">
            {unused.map((g) => (
              <li key={g.id} className="flex items-center gap-3 py-2">
                <Summary catalog={catalog} group={g} />
                <button type="button" className="btn-soft shrink-0" aria-label={`เพิ่ม ${g.name}`} onClick={() => onChange((ids) => [...ids, g.id])}>เพิ่ม</button>
              </li>
            ))}
          </ul>
          <div className="sticky -bottom-5 -mx-5 -mb-5 bg-white px-5 pt-3 pb-5"><button type="button" className="btn-main min-h-14 w-full text-lg" onClick={close}>เสร็จ</button></div>
        </Dialog>
      )}
      {open !== null && open !== 'pick' && (
        <GroupForm catalog={catalog} row={open === 'new' ? null : open} product={product} onClose={close}
          onSaved={(id) => onChange((ids) => (open === 'new' ? [...ids, id] : ids.map((x) => (x === open.id ? id : x))))} />
      )}
    </>
  );
}

function Summary({ catalog, group }: { catalog: Catalog; group: OptionGroup }) {
  const names = optionsOf(catalog, group).map((o) => `${o.name}${o.priceDelta > 0 ? ` +${formatBaht(o.priceDelta)}` : ''}${o.soldOut ? ' (หมด)' : ''}`);
  return (
    <div className="min-w-0 flex-1">
      <p className="font-semibold">{group.name} <span className="text-sm font-normal text-stone-600">{limitText(group)}</span></p>
      <p className="text-sm text-stone-600">{names.join(' · ') || 'ยังไม่มีตัวเลือกข้างใน'}</p>
    </div>
  );
}
