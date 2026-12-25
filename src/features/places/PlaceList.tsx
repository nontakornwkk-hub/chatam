import type { PlaceEdit, PlaceKind } from '../../domain/place';
import { PLACE_LOOK } from '../../map/place-look';
import { Icon } from '../../ui/Icon';

/** tag บอกว่าเจ้าของเคยทำอะไรกับสถานที่นี้ */
export type ListedPlace = PlaceEdit & { tag?: string };

const Dot = ({ kind }: { kind: PlaceKind }) => (
  <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full text-white" style={{ background: PLACE_LOOK[kind].color }}>
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="size-5"><path d={PLACE_LOOK[kind].path} /></svg>
  </span>
);

type Props = { query: string; onQuery: (q: string) => void; found: ListedPlace[]; mine: ListedPlace[]; ready: boolean; onOpen: (p: ListedPlace) => void; onAdd: () => void };
/** ทุกอย่างที่แตะบนแผนที่ได้ หาจากรายการนี้ได้ด้วย */
export function PlaceList({ query, onQuery, found, mine, ready, onOpen, onAdd }: Props) {
  const searching = query.trim() !== '';
  const list = searching ? found : mine;
  return (
    <div className="flex flex-1 flex-col gap-3">
      <label className="relative block"><span className="sr-only">ค้นหาชื่อสถานที่</span><Icon name="search" className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2" />
        <input type="search" className="field pl-12 text-lg" placeholder="ค้นหาชื่อสถานที่" value={query} onChange={(e) => onQuery(e.target.value)} /></label>
      <h3 className="font-semibold">{searching ? (list.length ? 'ผลค้นหา' : `ไม่เจอ “${query.trim()}”`) : mine.length ? `ที่คุณเพิ่มหรือแก้ไว้ ${mine.length} แห่ง` : 'ยังไม่ได้แก้อะไร'}</h3>
      {list.length === 0 && <p className="text-stone-600">{searching ? 'เลื่อนแผนที่ไปที่ร้าน แล้วกดเพิ่มสถานที่' : 'แตะร้านบนแผนที่หรือค้นชื่อ เพื่อเปลี่ยนชื่อ ย้ายจุด หรือซ่อน'}</p>}
      <ul className="space-y-2">
        {list.map((p) => (
          <li key={p.id}>
            <button type="button" className="flex min-h-14 w-full items-center gap-3 rounded-2xl bg-white px-3 py-2 text-left active:bg-stone-100" onClick={() => onOpen(p)}>
              <Dot kind={p.kind} />
              <span className="min-w-0 flex-1"><span className="block font-semibold wrap-break-word">{p.name}</span><span className="block text-sm text-stone-600">{PLACE_LOOK[p.kind].label}</span></span>
              {p.tag && <span className="shrink-0 rounded-full bg-brand-tint px-3 py-1 text-sm font-semibold">{p.tag}</span>}
            </button>
          </li>
        ))}
      </ul>
      <div className="sticky -bottom-4 -mx-4 mt-auto -mb-4 bg-panel p-4"><button type="button" className="btn-main min-h-14 w-full text-lg" disabled={!ready} onClick={onAdd}><Icon name="plus" className="size-5" />เพิ่มสถานที่ตรงกลางแผนที่</button></div>
    </div>
  );
}
