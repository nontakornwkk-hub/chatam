import { AuthError, getBackend, OfflineError } from '../../backend';
import type { CatalogRow } from '../../domain/api';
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
    console.error(e);
    return 'ข้อมูลไม่ถูกต้อง ตรวจแล้วลองอีกครั้ง';
  }
}
export const saveRow = (row: CatalogRow) => saveAndRefresh(() => getBackend().call('save_catalog', row));
