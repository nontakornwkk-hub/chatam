import { z } from 'zod';
import { MENU_BAR, MENU_IMAGE_MAX, MENU_SIZE, menuHasPoints, menuTiles } from '../src/domain/line-menu';
import { type Call, Refused } from './env';
import { line } from './line';
import { settingsQuery, type SettingsRow, toSettings } from './settings';

/** ชื่อภายใน ใช้หาเมนูที่เว็บนี้สร้าง เมนูอื่นของร้านไม่แตะ */
const NAME = 'chatam-menu';
const PATH = '/v2/bot/richmenu';
const saveSchema = z.object({ /** ปุ่มที่วาดไว้ในรูป */ tiles: z.number().int(), image: z.base64().max(Math.ceil(MENU_IMAGE_MAX / 3) * 4) });

const ours = async (env: Call, token: string) => (await line<{ richmenus: { richMenuId: string; name: string }[] }>(env, token, 'GET', `${PATH}/list`)).richmenus.filter((m) => m.name === NAME).map((m) => m.richMenuId);
export const hasMenu = async (env: Call, token: string) => (await ours(env, token)).length > 0;
async function drop(env: Call, token: string, ids: string[]) {
  for (const id of ids) await line(env, token, 'DELETE', `${PATH}/${id}`);
}
const tokenOf = async (db: D1Database) => {
  const s = (await settingsQuery(db).first<SettingsRow>())!;
  if (!s.line_token) throw new Refused('LINE_TOKEN');
  return { token: s.line_token, settings: toSettings(s) };
};

/** ใส่เมนูใหม่ให้ทุกคนก่อนแล้วค่อยลบของเก่า ลูกค้าจึงไม่เห็นช่วงที่ไม่มีเมนู */
export async function saveLineMenu(db: D1Database, args: unknown, env: Call) {
  const a = saveSchema.parse(args);
  const { token, settings } = await tokenOf(db);
  // เมนูของลูกค้าจริงต้องไม่พาไปเครื่องของเจ้าของ
  if (!env.origin.startsWith('https:') && !env.LINE_URL) throw new Refused('LINE_LOCAL');
  const tiles = menuTiles(menuHasPoints(settings));
  if (tiles.length !== a.tiles) throw new Refused('LINE_MENU_OLD');
  const old = await ours(env, token);
  const { richMenuId } = await line<{ richMenuId: string }>(env, token, 'POST', PATH, {
    size: MENU_SIZE, selected: true, name: NAME, chatBarText: MENU_BAR,
    areas: tiles.map(({ x, y, width, height, label, path }) => ({ bounds: { x, y, width, height }, action: { type: 'uri', label, uri: env.origin + path } })),
  });
  try {
    await line(env, token, 'POST', `${PATH}/${richMenuId}/content`, Uint8Array.from(atob(a.image), (c) => c.charCodeAt(0)));
    await line(env, token, 'POST', `/v2/bot/user/all/richmenu/${richMenuId}`);
  } catch (e) {
    await drop(env, token, [richMenuId]).catch(() => {});
    throw e;
  }
  // เมนูใหม่ใช้ได้แล้ว ของเก่าลบไม่ได้ก็ไม่มีใครเห็น ครั้งหน้าลบซ้ำได้
  await drop(env, token, old).catch((e: unknown) => console.error('line menu', e instanceof Error ? e.message : ''));
  return { ok: true };
}

export async function removeLineMenu(db: D1Database, _args: unknown, env: Call) {
  const { token } = await tokenOf(db);
  await drop(env, token, await ours(env, token));
  return { ok: true };
}
