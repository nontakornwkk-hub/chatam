import { lazy, type ReactNode, Suspense, useId, useState } from 'react';
import type { DeliveryRules, Spot } from '../../domain/delivery';
import { EditDialog, Field } from '../menu/form-parts';
import { saveDelivery } from './actions';
import { allTimes, deliveryForm, readDelivery } from './delivery-form';
import { FeeFields, RoundFields, RulesSummary, ShopPin } from './DeliveryFields';

const PinPicker = lazy(() => import('../../map/PinPicker').then((m) => ({ default: m.PinPicker })));

/** ทุกอย่างของการจัดส่งอยู่ที่เดียว ล่างสุดสรุปเป็นประโยคให้ตรวจก่อนบันทึก */
export function DeliverySettings({ rules, shop, onClose }: { rules: DeliveryRules; shop: Spot | null; onClose: () => void }) {
  const [form, setForm] = useState(() => deliveryForm(rules, shop));
  const [placing, setPlacing] = useState(false);
  const { rules: next, problems } = readDelivery(form);
  const parts = { form, problems, set: (change: Partial<typeof form>) => setForm((f) => ({ ...f, ...change })) };
  return (
    <>
      <EditDialog title="ตั้งค่าส่ง" values={[{ ...form, times: allTimes(form), time: '' }]} valid={next !== null && !problems.spot} onClose={onClose}
        onSave={() => saveDelivery(next!, JSON.stringify(form.spot) === JSON.stringify(shop) ? undefined : form.spot)} footer={<RulesSummary rules={next} />}>
        <Group title="รอบส่ง"><RoundFields {...parts} /></Group>
        <Group title="ค่าส่ง"><FeeFields {...parts} /></Group>
        <Group title="ร้าน">
          <ShopPin {...parts} onPlace={() => setPlacing(true)} />
          <Field label="เบอร์ร้าน ให้ลูกค้ากดโทรจากลิงก์ติดตาม" value={form.phone} numeric onChange={(phone) => parts.set({ phone })} problem={problems.phone} />
        </Group>
      </EditDialog>
      {placing && <Suspense><PinPicker title="ตำแหน่งร้าน" confirm="ใช้ตำแหน่งนี้" spot={form.spot} shop={null} onSave={(spot) => { parts.set({ spot }); return Promise.resolve(null); }} onClose={() => setPlacing(false)} /></Suspense>}
    </>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return <section aria-labelledby={id} className="card space-y-4 p-4"><h3 id={id} className="text-lg font-bold">{title}</h3>{children}</section>;
}
