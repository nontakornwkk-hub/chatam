import { useRef, useState } from 'react';
import { drinkIds } from '../domain/drinks';
import type { LineCustomer } from '../domain/line';
import { earnText, needOf, rewardText } from '../domain/member';
import type { Banner, Slot } from '../domain/shop';
import type { ShopMenu } from '../domain/table-order';
import { Avatar } from '../features/members/parts';
import { Icon } from '../ui/Icon';
import { MenuArt } from '../ui/MenuArt';
import { cupOf } from '../ui/pastel';
import { type Mode, SlotPicker } from './SlotPicker';
import { Choice, RoundButton } from './ui';

type HeadProps = { menu: ShopMenu; me: LineCustomer | null; news: number; onOrders: () => void; onPoints: () => void; onAccount: () => void };
export function HomeHead({ menu, me, news, onOrders, onPoints, onAccount }: HeadProps) {
  return (
    <header className="flex items-center gap-2 px-4 pt-4">
      <h1 className="min-w-0 flex-1 leading-tight"><span className="block text-sm text-stone-600">{me ? 'สวัสดี,' : 'สั่งล่วงหน้ากับ'}</span>{' '}<span className="block truncate text-xl font-bold">{me ? `คุณ${me.name}` : menu.shopName}</span></h1>
      {me?.points != null && <button className="flex h-12 shrink-0 items-center gap-1 rounded-full bg-brand-tint px-3.5 font-bold tabular-nums active:brightness-95" aria-label={`${me.points} แต้ม`} onClick={onPoints}><Star className="size-4.5" />{me.points}</button>}
      <RoundButton icon="bell" label="สถานะออเดอร์" count={news} onClick={onOrders} />
      {menu.login && <AccountButton me={me} onClick={onAccount} />}
    </header>
  );
}
export const Star = ({ className }: { className: string }) => <span aria-hidden className={`inline-block [&_path]:fill-current ${className}`}><Icon name="star" className="size-full" /></span>;
export function AccountButton({ me, onClick }: { me: LineCustomer | null; onClick: () => void }) {
  if (!me) return <RoundButton icon="user" label="บัญชีของฉัน" onClick={onClick} className="bg-brand-tint active:brightness-95" />;
  return <button aria-label="บัญชีของฉัน" onClick={onClick} className="shrink-0 rounded-full"><Avatar name={me.name} picture={me.picture} className="size-12 bg-brand-tint text-lg" /></button>;
}

export function OnlineTop({ menu, mode, modes, slot, onMode, onSlot, onItem, onPoints }: { menu: ShopMenu; mode: Mode; modes: readonly (readonly [Mode, string])[]; slot: Slot | null; onMode: (m: Mode) => void; onSlot: (s: Slot) => void; onItem: (id: string) => void; onPoints: () => void }) {
  return (
    <>
      <div className="space-y-3 px-4 pt-3">
        {modes.length > 1 && <Choice label="วิธีรับของ" value={mode} options={modes} onChange={onMode} />}
        {menu.open && <SlotPicker mode={mode} shop={menu.online!} slot={slot} onPick={onSlot} />}
      </div>
      <Banners menu={menu} onItem={onItem} onPoints={onPoints} />
    </>
  );
}

/** ของที่เจ้าของพิมพ์มาก่อน แล้วเติมด้วยเมนูใหม่และกติกาแต้มที่มีอยู่จริง */
function bannersOf(menu: ShopMenu): Banner[] {
  const own = menu.online!.banners;
  const fresh = menu.products.filter((p) => p.badge === 'new' && !p.soldOut && !own.some((b) => b.productId === p.id)).slice(0, 2)
    .map((p) => ({ id: `new-${p.id}`, tag: 'เมนูใหม่', title: p.name, text: p.detail ?? '', productId: p.id }));
  const points = menu.points && menu.login ? [{ id: 'points', tag: 'สะสมแต้ม', title: `ครบ ${needOf(menu.points)} แต้ม ${rewardText(menu.points)}`, text: earnText(menu.points), productId: null }] : [];
  return [...own, ...fresh, ...points].slice(0, 6);
}
const TONES = [{ card: 'bg-[#dcd5f5]', tag: 'bg-white', text: 'text-stone-700', button: 'bg-ink text-white' }, { card: 'bg-ink text-white', tag: 'bg-brand text-ink', text: 'text-stone-300', button: 'bg-white text-ink' }, { card: 'bg-mint', tag: 'bg-white', text: 'text-stone-700', button: 'bg-ink text-white' }];

function Banners({ menu, onItem, onPoints }: { menu: ShopMenu; onItem: (id: string) => void; onPoints: () => void }) {
  const banners = bannersOf(menu);
  const drinks = drinkIds(menu);
  const [at, setAt] = useState(0);
  const strip = useRef<HTMLDivElement>(null);
  if (banners.length === 0) return <div className="h-3" />;
  const look = () => {
    const el = strip.current!;
    const end = el.scrollWidth - el.clientWidth;
    setAt(end > 0 ? Math.round((el.scrollLeft / end) * (banners.length - 1)) : 0);
  };
  return (
    <section aria-label="ข่าวจากร้าน" className="pt-4">
      <div ref={strip} onScroll={look} className="flex snap-x snap-mandatory scroll-pl-4 gap-2.5 overflow-x-auto px-4 [scrollbar-width:none]">
        {banners.map((b, i) => {
          const tone = TONES[i % TONES.length]!;
          const product = menu.products.find((p) => p.id === b.productId && !p.soldOut);
          return (
            <article key={b.id} className={`relative flex min-h-34 shrink-0 snap-start flex-col items-start overflow-hidden rounded-[1.75rem] p-4 ${banners.length > 1 ? 'w-[82%] sm:w-80' : 'w-full'} ${tone.card}`}>
              {b.tag && <span className={`rounded-lg px-2 py-0.5 text-xs font-semibold ${tone.tag}`}>{b.tag}</span>}
              <h2 className="mt-1 max-w-[68%] text-lg leading-snug font-bold wrap-break-word">{b.title}</h2>
              {b.text && <p className={`mb-2 max-w-[68%] text-sm wrap-break-word ${tone.text}`}>{b.text}</p>}
              {product ? <button className={`mt-auto min-h-11 rounded-[1rem] px-3.5 text-sm font-semibold ${tone.button}`} disabled={!menu.open} onClick={() => onItem(product.id)}>สั่งเลย</button>
                : b.id === 'points' && <button className={`mt-auto min-h-11 rounded-[1rem] px-3.5 text-sm font-semibold ${tone.button}`} onClick={onPoints}>ดูแต้ม</button>}
              <MenuArt drink={!product || drinks.has(product.id)} tint={product ? cupOf(product.id) : ['#6B4FC0', '#2B2340']} className="absolute -right-1 -bottom-4 h-28" />
            </article>
          );
        })}
      </div>
      {banners.length > 1 && <div aria-hidden className="flex justify-center gap-1.5 pt-3">{banners.map((b, i) => <span key={b.id} className={`h-1.5 rounded-full transition-all ${i === at ? 'w-4 bg-ink' : 'w-1.5 bg-stone-300'}`} />)}</div>}
    </section>
  );
}
