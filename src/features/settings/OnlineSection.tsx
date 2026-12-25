import type { Catalog } from '../../domain/api';
import { SHOP_PATH } from '../../domain/shop';
import { Copy } from '../../ui/Copy';
import { Icon } from '../../ui/Icon';
import { isTrial } from '../../ui/trial';
import { Field } from '../menu/form-parts';
import { type BannerForm, type Draft, type Form, MAX_BANNERS, MAX_PROMOS, type Problems, type PromoForm } from './form';
import { Card, ToggleRow } from './parts';

type Props = { form: Form; problems: Problems; set: (change: Draft) => void; catalog: Catalog };
const swap = <T,>(rows: T[], i: number, change: Partial<T>) => rows.map((r, n) => (n === i ? { ...r, ...change } : r));
const Wrong = ({ children }: { children: string | undefined }) => (children ? <p role="alert" className="text-sm font-semibold text-amber-900">{children}</p> : null);

export function OnlineSection({ form, problems, set, catalog }: Props) {
  const url = `${window.location.origin}${SHOP_PATH}`;
  const rounds = (catalog.settings.delivery?.times.length ?? 0) > 0;
  const promo = (i: number, change: Partial<PromoForm>) => set({ promos: swap(form.promos, i, change) });
  const banner = (i: number, change: Partial<BannerForm>) => set({ banners: swap(form.banners, i, change) });
  return (
    <>
      <Card title="หน้าร้านออนไลน์" detail="ลูกค้าเปิดลิงก์นี้เพื่อสั่งล่วงหน้า วางในเมนู LINE หรือหน้าเพจได้">
        <Copy label="ลิงก์ให้ลูกค้า" text={url} />
        {isTrial() && <p className="text-sm text-stone-600">ลิงก์นี้เปิดได้เฉพาะเครื่องนี้ ใช้ลิงก์จากเว็บจริงส่งให้ลูกค้า</p>}
        <a className="btn-soft w-full" href={SHOP_PATH} target="_blank" rel="noreferrer">เปิดหน้าลูกค้า<Icon name="next" className="size-5" /></a>
      </Card>
      <Card title="รอบมารับเอง">
        <ToggleRow label="รับสั่งแบบมารับเอง" detail={form.pickOn ? 'เปิดอยู่ ลูกค้าเลือกรอบแล้วสั่งได้' : 'ปิดอยู่'} checked={form.pickOn} onChange={(pickOn) => set({ pickOn })} />
        {form.pickOn && (
          <>
            <div className="grid grid-cols-2 gap-3">
              {([['pickFrom', 'รอบแรก'], ['pickTo', 'รอบสุดท้าย']] as const).map(([key, label]) => <label key={key} className="block"><span className="mb-1 block font-semibold">{label}</span><input type="time" className="field text-lg" value={form[key]} onChange={(e) => set({ [key]: e.target.value })} /></label>)}
            </div>
            <Wrong>{problems.pickTo}</Wrong>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="ห่างกันกี่นาที" numeric value={form.pickStep} onChange={(pickStep) => set({ pickStep })} problem={problems.pickStep} />
              <Field label="รับได้กี่ชิ้นต่อรอบ" numeric value={form.pickCap} onChange={(pickCap) => set({ pickCap })} problem={problems.pickCap} />
              <Field label="ทำชิ้นละกี่นาที" numeric value={form.pickMin} onChange={(pickMin) => set({ pickMin })} problem={problems.pickMin} />
            </div>
            <p className="text-sm text-stone-600">เวลาทำต่อชิ้นใช้คำนวณเวลาพร้อมรับที่ลูกค้าเห็น</p>
          </>
        )}
      </Card>
      <Card title="จัดส่ง" detail="ใช้รอบส่งและค่าส่งเดียวกับหน้าจัดส่ง ลูกค้าต้องโอนและแนบสลิปก่อน">
        <ToggleRow label="รับสั่งแบบจัดส่ง" detail={!form.pickShip ? 'ปิดอยู่' : rounds ? 'เปิดอยู่ ลูกค้าเลือกรอบส่งได้' : 'เปิดอยู่ แต่ยังไม่มีรอบส่งประจำ เพิ่มได้ในหมวดรอบส่ง'} checked={form.pickShip} onChange={(pickShip) => set({ pickShip })} />
      </Card>
      <Card title="โค้ดส่วนลด" detail="ใช้ได้เฉพาะหน้าร้านออนไลน์ บิลละหนึ่งโค้ด">
        <Wrong>{problems.promos}</Wrong>
        {form.promos.map((p, i) => (
          <fieldset key={p.id} className="space-y-3 rounded-2xl bg-white p-4"><legend className="sr-only">โค้ดที่ {i + 1}</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="โค้ด" value={p.code} maxLength={20} placeholder="เช่น FRIES10" onChange={(code) => promo(i, { code: code.toUpperCase() })} />
              <div><span className="mb-1 block font-semibold">ลดแบบ</span><div className="grid grid-cols-2 gap-2">{([['baht', 'บาท'], ['percent', '%']] as const).map(([kind, name]) => <button key={kind} type="button" className="chip" aria-pressed={p.kind === kind} onClick={() => promo(i, { kind })}>{name}</button>)}</div></div>
              <Field label={p.kind === 'baht' ? 'ลดกี่บาท' : 'ลดกี่เปอร์เซ็นต์'} numeric value={p.value} onChange={(value) => promo(i, { value })} />
              <Field label="ซื้อขั้นต่ำ (บาท) เว้นว่างได้" numeric value={p.min} onChange={(min) => promo(i, { min })} />
              <Field label="ใช้ได้ทั้งหมดกี่ครั้ง เว้นว่างได้" numeric value={p.max} onChange={(max) => promo(i, { max })} />
              <label className="block"><span className="mb-1 block font-semibold">ใช้ได้ถึงวันที่ เว้นว่างได้</span><input type="date" className="field text-lg" value={p.ends} onChange={(e) => promo(i, { ends: e.target.value })} /></label>
            </div>
            <button type="button" className="btn-soft text-red-700" onClick={() => set({ promos: form.promos.filter((_, n) => n !== i) })}>ลบโค้ดนี้</button>
          </fieldset>
        ))}
        {form.promos.length < MAX_PROMOS && <button type="button" className="btn-soft w-full" onClick={() => set({ promos: [...form.promos, { id: crypto.randomUUID(), code: '', kind: 'baht', value: '', min: '', max: '', ends: '' }] })}><Icon name="plus" className="size-5" />เพิ่มโค้ด</button>}
      </Card>
      <Card title="ป้ายหน้าแรก" detail="ขึ้นก่อนป้ายเมนูใหม่และป้ายแต้มที่ระบบทำให้เอง">
        <Wrong>{problems.banners}</Wrong>
        {form.banners.map((b, i) => (
          <fieldset key={b.id} className="space-y-3 rounded-2xl bg-white p-4"><legend className="sr-only">ป้ายที่ {i + 1}</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="ข้อความใหญ่" value={b.title} maxLength={40} placeholder="เช่น ชาไทยปั่นมาแล้ว" onChange={(title) => banner(i, { title })} />
              <Field label="ป้ายเล็ก เว้นว่างได้" value={b.tag} maxLength={20} placeholder="เช่น โปรโมชั่น" onChange={(tag) => banner(i, { tag })} />
              <Field label="รายละเอียด เว้นว่างได้" value={b.text} maxLength={80} onChange={(text) => banner(i, { text })} />
              <label className="block"><span className="mb-1 block font-semibold">ปุ่มสั่งเลยเปิดเมนู</span><select className="field text-lg" value={b.productId} onChange={(e) => banner(i, { productId: e.target.value })}><option value="">ไม่มีปุ่ม</option>{catalog.products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
            </div>
            <button type="button" className="btn-soft text-red-700" onClick={() => set({ banners: form.banners.filter((_, n) => n !== i) })}>ลบป้ายนี้</button>
          </fieldset>
        ))}
        {form.banners.length < MAX_BANNERS && <button type="button" className="btn-soft w-full" onClick={() => set({ banners: [...form.banners, { id: crypto.randomUUID(), tag: '', title: '', text: '', productId: '' }] })}><Icon name="plus" className="size-5" />เพิ่มป้าย</button>}
      </Card>
    </>
  );
}
