import type { FormEvent } from 'react';
import { PLACE_KINDS, type PlaceEdit } from '../../domain/place';
import { PLACE_LOOK } from '../../map/place-look';
import { Field, Pick, Picks } from '../menu/form-parts';

type Props = {
  draft: PlaceEdit; isNew: boolean; /** ระยะที่ย้ายจากเดิม */ moved: string | null; /** ซูมใกล้พอให้เชื่อจุดได้ */ ready: boolean; busy: boolean; dirty: boolean;
  onChange: (change: Partial<PlaceEdit>) => void; onSave: (e: FormEvent) => void; onCancel: () => void;
  onHide?: () => void; /** มีเมื่อแก้จากข้อมูลตั้งต้น */ onReset?: () => void; /** มีเมื่อเพิ่มเอง */ onRemove?: () => void;
};
export function PlaceForm({ draft, isNew, moved, ready, busy, dirty, onChange, onSave, onCancel, onHide, onReset, onRemove }: Props) {
  const named = draft.name.trim() !== '';
  return (
    <form noValidate onSubmit={onSave} className="flex flex-1 flex-col gap-4">
      <h3 className="text-xl font-semibold">{isNew ? 'เพิ่มสถานที่' : 'แก้สถานที่'}</h3>
      <p role="status" className="rounded-2xl bg-white px-4 py-3 text-sm">{!ready ? 'ซูมเข้าอีกให้เห็นตัวร้าน จึงจะบันทึกจุดได้' : isNew ? 'เลื่อนแผนที่ให้ปลายหมุดตรงร้าน' : moved ? `ย้ายจากเดิม ${moved}` : 'ถ้าจุดผิด เลื่อนแผนที่ให้ปลายหมุดตรงร้าน'}</p>
      <div>
        <Field label="ชื่อสถานที่" value={draft.name} onChange={(name) => onChange({ name })} problem={!isNew && !named && 'ใส่ชื่อสถานที่'} />
        <p className="mt-1 text-sm text-stone-600">ลูกค้าเห็นชื่อนี้ตอนปักหมุดด้วย อย่าใส่ชื่อหรือบ้านของลูกค้า</p>
      </div>
      <Picks legend="ประเภท">{PLACE_KINDS.map((k) => <Pick key={k} group="kind" label={PLACE_LOOK[k].label} checked={draft.kind === k} onChange={() => onChange({ kind: k })} />)}</Picks>
      {(onHide || onReset || onRemove) && (
        <div className="flex flex-wrap gap-2">
          {onHide && <button type="button" className="btn-soft flex-1" disabled={busy} onClick={onHide}>{draft.hidden ? 'แสดงบนแผนที่' : 'ซ่อนจากแผนที่'}</button>}
          {onReset && <button type="button" className="btn-soft flex-1" disabled={busy} onClick={onReset}>กลับเป็นข้อมูลเดิม</button>}
          {onRemove && <button type="button" className="btn-soft flex-1 text-red-700" disabled={busy} onClick={onRemove}>ลบสถานที่</button>}
        </div>
      )}
      <div className="sticky -bottom-4 -mx-4 mt-auto -mb-4 flex gap-2 bg-panel p-4">
        <button type="button" className="btn-soft min-h-14" disabled={busy} onClick={onCancel}>ยกเลิก</button>
        <button className="btn-main min-h-14 flex-1 text-lg" disabled={busy || !named || !dirty || !ready}>{busy ? 'กำลังบันทึก…' : 'บันทึก'}</button>
      </div>
    </form>
  );
}
