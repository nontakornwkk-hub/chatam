import { useState } from 'react';
import type { OptionGroup, Product } from '../domain/api';
import { type CartLine, lineTotal } from '../domain/cart';
import { drinkIds } from '../domain/drinks';
import { earnedFrom } from '../domain/member';
import { formatBaht } from '../domain/money';
import { defaultSelection, groupsOf, makeLine, MAX_OPTIONS, missingGroups, optionsOf, toggleOption } from '../domain/options';
import { MAX_QTY, type ShopMenu } from '../domain/table-order';
import { Icon } from '../ui/Icon';
import { MenuArt } from '../ui/MenuArt';
import { cupOf, pastelOf } from '../ui/pastel';
import { Foot, PHOTOS, Pill, Price, RoundButton } from './ui';

const ruleOf = (g: OptionGroup, picked: number) =>
  g.required ? `จำเป็น · เลือก ${g.maxSelect === 1 ? 1 : `${picked}/${g.maxSelect}`}` : `ไม่บังคับ · เลือกแล้ว ${picked}${g.maxSelect < MAX_OPTIONS ? `/${g.maxSelect}` : ''}`;

export function ItemPage({ menu, product, editing, onAdd, onBack }: { menu: ShopMenu; product: Product; /** รายการในตะกร้าที่กลับมาแก้ */ editing?: CartLine; onAdd: (line: CartLine) => void; onBack: () => void }) {
  const [selected, setSelected] = useState(() => (editing ? groupsOf(menu, product).flatMap((g) => optionsOf(menu, g)).filter((o) => !o.soldOut && editing.options.some((x) => x.optionId === o.id)).map((o) => o.id) : defaultSelection(menu, product)));
  const [qty, setQty] = useState(editing?.qty ?? 1);
  const [note, setNote] = useState(editing?.note ?? '');
  const missing = missingGroups(menu, product, selected)[0];
  const line = makeLine(menu, product.id, selected, qty, note);
  const drinks = drinkIds(menu);
  const points = menu.login && menu.points ? earnedFrom(menu.points, [line], lineTotal(line), drinks) : 0;
  const step = 'grid size-11 place-items-center rounded-full bg-rail-control disabled:text-stone-500';
  return (
    <div className="absolute inset-0 z-20 flex flex-col bg-white">
      <main className="min-h-0 flex-1 overflow-y-auto pb-28 [scrollbar-width:none]">
        <div className="relative m-2 grid h-75 place-items-center overflow-hidden rounded-[2.25rem]" style={{ backgroundColor: pastelOf(product.id) }}>
          {product.imageId ? <img src={`${PHOTOS}/${product.imageId}`} alt="" className="absolute inset-0 size-full object-cover" /> : <MenuArt drink={drinks.has(product.id)} tint={cupOf(product.id)} className="mb-6 h-42" />}
          <div className="absolute inset-x-3 top-3 flex items-center justify-between"><RoundButton icon="back" label="กลับ" onClick={onBack} className="bg-white" />{points > 0 && <Pill>+{points} แต้ม</Pill>}</div>
          <div className="absolute inset-x-4 bottom-4 flex items-end justify-between gap-3">
            <h1 className={`min-w-0 text-2xl leading-snug font-bold wrap-break-word ${product.imageId ? 'rounded-2xl bg-white px-3 py-1' : ''}`}>{product.name}</h1>
            <span className="shrink-0 rounded-2xl bg-white px-3 py-1 text-lg font-bold"><Price v={product.price} /></span>
          </div>
        </div>
        <div className="space-y-6 px-4.5 pt-2">
          {product.detail && <p className="text-stone-700">{product.detail}</p>}
          {groupsOf(menu, product).map((g) => {
            const options = optionsOf(menu, g);
            return (
              <fieldset key={g.id}>
                <legend className="mb-2.5 flex w-full items-baseline justify-between gap-3"><span className="text-lg font-semibold">{g.name}</span>{' '}<span className="shrink-0 text-sm text-stone-600">{ruleOf(g, options.filter((o) => selected.includes(o.id)).length)}</span></legend>
                <div className="flex flex-wrap gap-2">
                  {options.map((o) => {
                    const checked = selected.includes(o.id);
                    return (
                      <label key={o.id} className="relative flex min-h-11 cursor-pointer items-center gap-1.5 rounded-[1rem] bg-panel px-3.5 font-medium has-checked:bg-ink has-checked:text-white has-disabled:cursor-not-allowed has-disabled:text-stone-500 has-disabled:line-through has-focus-visible:outline-2 has-focus-visible:outline-offset-2">
                        <input className="absolute inset-0 size-full cursor-pointer opacity-0" type={g.required && g.maxSelect === 1 ? 'radio' : 'checkbox'} name={g.id} checked={checked} disabled={o.soldOut && !checked} onChange={() => setSelected((s) => toggleOption(menu, g, s, o.id))} />
                        {o.name}{o.soldOut ? <span className="text-sm">หมด</span> : o.priceDelta > 0 && <span className="text-sm font-normal opacity-75">+฿{formatBaht(o.priceDelta)}</span>}
                      </label>
                    );
                  })}
                </div>
              </fieldset>
            );
          })}
          <label className="block"><span className="mb-2.5 block"><span className="text-lg font-semibold">หมายเหตุถึงร้าน</span>{' '}<span className="text-sm text-stone-600">ไม่บังคับ</span></span>
            <textarea className="min-h-22 w-full resize-none rounded-[1.35rem] bg-panel p-4" value={note} maxLength={200} placeholder="เช่น ไม่ใส่หลอด" onChange={(e) => setNote(e.target.value)} />
          </label>
        </div>
      </main>
      <Foot>
        <div className="flex items-center gap-1.5 rounded-[1.75rem] bg-ink p-2 text-white shadow-xl">
          <button className={step} aria-label="ลดจำนวน" disabled={qty === 1} onClick={() => setQty(qty - 1)}><Icon name="minus" className="size-5" /></button>
          <span className="min-w-6 text-center text-lg font-bold tabular-nums" aria-live="polite">{qty}</span>
          <button className={step} aria-label="อีกหนึ่งชิ้น" disabled={qty >= MAX_QTY} onClick={() => setQty(qty + 1)}><Icon name="plus" className="size-5" /></button>
          <button className="btn-main ml-1 min-h-12 min-w-0 flex-1 justify-between rounded-[1.35rem] px-4" disabled={!!missing} onClick={() => onAdd(line)}>
            <span className="truncate">{missing ? `เลือก${missing.name}ก่อน` : editing ? 'บันทึก' : 'ใส่ตะกร้า'}</span>{' '}<Price v={lineTotal(line)} />
          </button>
        </div>
      </Foot>
    </div>
  );
}
