import { AuthError, getBackend, OfflineError, RejectedError } from '../../backend';
import type { CatalogRow, Option, OptionGroup } from '../../domain/api';
import { refreshCatalog } from '../../local/catalog';

/** บันทึกที่เซิร์ฟเวอร์แล้วดึงเมนูใหม่ คืนข้อความเมื่อไม่สำเร็จ */
export async function saveAndRefresh(work: () => Promise<unknown>): Promise<string | null> {
  try {
    await work();
    await refreshCatalog(getBackend());
    return null;
  } catch (e) {
    if (e instanceof AuthError) return 'ล็อกอินหมดอายุ เข้าสู่ระบบใหม่แล้วบันทึกอีกครั้ง';
    if (e instanceof OfflineError) return 'บันทึกไม่สำเร็จ ต้องต่ออินเทอร์เน็ตก่อน';
    if (e instanceof RejectedError && e.message === 'LINE_TOKEN') return 'LINE ไม่รับ Channel access token นี้ คัดลอกใหม่ให้ครบแล้วบันทึกอีกครั้ง';
    if (e instanceof RejectedError && e.message === 'WEAK_CODE') return 'รหัสนี้ใช้ไม่ได้ ลองรหัสอื่น';
    if (e instanceof RejectedError && e.message === 'LINE_LOCAL') return 'หน้านี้เป็นตัวทดลองในเครื่อง สร้างเมนูได้จากเว็บร้านจริง';
    if (e instanceof RejectedError && e.message === 'LINE_MENU_OLD') return 'การตั้งค่าเพิ่งเปลี่ยน กดสร้างอีกครั้ง';
    console.error(e);
    return 'ข้อมูลไม่ถูกต้อง ตรวจแล้วลองอีกครั้ง';
  }
}
export const saveRow = (row: CatalogRow) => saveAndRefresh(() => getBackend().call('save_catalog', row));

export type GroupChange = { group: OptionGroup; options: Option[]; removed: Option[]; isNew: boolean };
/** ค่าที่เลือกไว้ก่อนต้องบันทึกหลังตัวเลือกมีอยู่แล้ว รหัสเดิมทุกครั้ง กดบันทึกซ้ำจึงไม่เกิดของซ้ำ */
export const saveGroup = ({ group, options, removed, isNew }: GroupChange) => saveAndRefresh(async () => {
  const save = (row: CatalogRow) => getBackend().call('save_catalog', row);
  if (isNew) await save({ entity: 'optionGroup', row: { ...group, defaultOptionIds: [] } });
  for (const row of options) await save({ entity: 'option', row });
  if (!isNew || group.defaultOptionIds.length > 0) await save({ entity: 'optionGroup', row: group });
  for (const row of removed) await save({ entity: 'option', row: { ...row, archived: true } });
});
