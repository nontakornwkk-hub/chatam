import { useState } from 'react';
import type { Spot } from '../domain/delivery';
import { findPlaces, type Place } from '../domain/place';
import { metersBetween, shortDistance } from '../domain/route';
import { Icon } from '../ui/Icon';
import { PLACE_LOOK } from './place-look';
import { PlaceDot } from './PlaceDot';

/** ค้นชื่อสถานที่ใกล้บ้าน ผลลัพธ์ทับบนแผนที่ */
export function PinSearch({ places, shop, onPick }: { places: Place[]; shop: Spot | null; onPick: (p: Place) => void }) {
  const [query, setQuery] = useState('');
  const found = findPlaces(places, query, 6);
  return (
    <div className="relative z-10">
      <label className="relative block"><span className="sr-only">ค้นหาสถานที่ใกล้บ้าน</span><Icon name="search" className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2" />
        <input type="search" className="field pl-12 text-lg" placeholder="ค้นหาร้านหรือสถานที่ใกล้ ๆ" value={query} onChange={(e) => setQuery(e.target.value)} /></label>
      {query.trim() !== '' && (
        <div className="absolute inset-x-0 top-full mt-2 max-h-[45dvh] overflow-y-auto rounded-[1.4rem] bg-white p-2 shadow-lg">
          {found.length === 0 && <p role="status" className="p-3">ไม่เจอ ลองชื่อร้าน วัด หรือโรงเรียนใกล้ ๆ</p>}
          <ul>
            {found.map((p) => (
              <li key={p.id}>
                <button type="button" className="flex min-h-14 w-full items-center gap-3 rounded-2xl px-2 py-1.5 text-left active:bg-stone-100" onClick={() => { setQuery(''); onPick(p); }}>
                  <PlaceDot kind={p.kind} />
                  <span className="min-w-0"><span className="block font-semibold wrap-break-word">{p.name}</span><span className="block text-sm text-stone-600">{PLACE_LOOK[p.kind].label}{shop && ` · ห่างจากร้านเรา ${shortDistance(metersBetween(shop, p))}`}</span></span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
