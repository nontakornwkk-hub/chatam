import { z } from 'zod';
import type { Bootstrap, ProductBadge } from '../src/domain/api';
import { businessDay } from '../src/domain/business-day';
import { type ShopTable, TABLE_KINDS, type TableKind } from '../src/domain/table';
import type { RoundRow } from '../src/domain/delivery';
import { Refused } from './env';
import { settingsQuery, toDevice, toSettings } from './settings';

const id = z.string().min(1).max(64);
const name = z.string().trim().min(1).max(80);
const sort = z.number().int();
const money = z.number().int().min(0).max(100_000_000);
const archived = z.boolean().default(false);
const saveSchema = z.discriminatedUnion('entity', [
  z.object({ entity: z.literal('category'), row: z.object({ id, name, sort, archived }) }),
  z.object({
    entity: z.literal('product'),
    row: z.object({
      id, categoryId: id, name, price: money, soldOut: z.boolean(), imageId: id.nullable(), sort, optionGroupIds: z.array(id).max(20), archived,
      // หน้าจอรุ่นเก่าไม่ส่งสองช่องนี้ ค่าเดิมต้องไม่หาย
      detail: z.string().trim().max(200).optional(), badge: z.enum(['', 'new', 'value']).optional(),
    }),
  }),
  z.object({
    entity: z.literal('optionGroup'),
    row: z.object({ id, name, required: z.boolean(), maxSelect: z.number().int().min(1).max(20), defaultOptionIds: z.array(id).max(20), sort, archived }),
  }),
  z.object({ entity: z.literal('option'), row: z.object({ id, groupId: id, name, priceDelta: money, soldOut: z.boolean(), sort, archived }) }),
  z.object({
    entity: z.literal('table'),
    row: z.object({ id, name: z.string().trim().min(1).max(20), kind: z.enum(Object.keys(TABLE_KINDS) as [TableKind, ...TableKind[]]), seats: z.number().int().min(1), sort, archived })
      .refine((t) => t.seats <= TABLE_KINDS[t.kind].max),
  }),
  z.object({ entity: z.literal('tableLayout'), row: z.object({ spots: z.array(z.object({ id, x: z.number().min(-50).max(50), z: z.number().min(0).max(50) })).min(1).max(50) }) }),
]);

function upsert(db: D1Database, table: string, row: Record<string, string | number | null>) {
  const cols = Object.keys(row);
  return db
    .prepare(`INSERT INTO ${table} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})
              ON CONFLICT (id) DO UPDATE SET ${cols.filter((c) => c !== 'id').map((c) => `${c} = excluded.${c}`).join(', ')}`)
    .bind(...Object.values(row));
}

export async function saveCatalog(db: D1Database, args: unknown) {
  const { entity, row } = saveSchema.parse(args);
  const statements: D1PreparedStatement[] = [];
  if (entity === 'category') {
    statements.push(upsert(db, 'categories', { id: row.id, name: row.name, sort: row.sort, archived: +row.archived }));
  } else if (entity === 'table') {
    statements.push(upsert(db, 'shop_tables', { id: row.id, name: row.name, kind: row.kind, seats: row.seats, sort: row.sort, archived: +row.archived }));
  } else if (entity === 'tableLayout') {
    for (const s of row.spots) statements.push(db.prepare('UPDATE shop_tables SET x = ?, z = ? WHERE id = ?').bind(s.x, s.z, s.id));
  } else if (entity === 'option') {
    statements.push(upsert(db, 'options', {
      id: row.id, group_id: row.groupId, name: row.name, price_delta: row.priceDelta, sold_out: +row.soldOut, sort: row.sort, archived: +row.archived,
    }));
  } else if (entity === 'optionGroup') {
    statements.push(upsert(db, 'option_groups', {
      id: row.id, name: row.name, required: +row.required, max_select: row.maxSelect,
      default_option_ids: JSON.stringify(row.defaultOptionIds), sort: row.sort, archived: +row.archived,
    }));
  } else {
    statements.push(
      upsert(db, 'products', {
        id: row.id, category_id: row.categoryId, name: row.name, price: row.price, sold_out: +row.soldOut,
        image_id: row.imageId, sort: row.sort, archived: +row.archived,
        ...(row.detail !== undefined && { detail: row.detail }), ...(row.badge !== undefined && { badge: row.badge }),
      }),
      db.prepare('DELETE FROM product_option_groups WHERE product_id = ?').bind(row.id),
      db
        .prepare('INSERT INTO product_option_groups (product_id, group_id, position) SELECT ?1, value, key FROM json_each(?2)')
        .bind(row.id, JSON.stringify([...new Set(row.optionGroupIds)])),
    );
  }
  statements.push(db.prepare('UPDATE settings SET catalog_version = catalog_version + 1 WHERE id = 1'));
  await db.batch(statements);
  return { ok: true };
}

type CategoryRow = { id: string; name: string; sort: number };
type ProductRow = CategoryRow & { category_id: string; price: number; sold_out: number; image_id: string | null; detail: string; badge: ProductBadge };
type GroupRow = CategoryRow & { required: number; max_select: number; default_option_ids: string };
type OptionRow = CategoryRow & { group_id: string; price_delta: number; sold_out: number };
const rows = <T>(r: D1Result | undefined) => r!.results as T[];

export async function getBootstrap(db: D1Database): Promise<Bootstrap> {
  const now = new Date();
  const since = businessDay(new Date(now.getTime() - 30 * 86400000), '00:00');
  const [settings, devices, categories, products, links, groups, options, best, tables, rounds] = await db.batch([
    settingsQuery(db),
    db.prepare('SELECT * FROM devices ORDER BY name'),
    db.prepare('SELECT * FROM categories WHERE archived = 0 ORDER BY sort, name'),
    db.prepare('SELECT * FROM products WHERE archived = 0 ORDER BY sort, name'),
    db.prepare('SELECT * FROM product_option_groups ORDER BY product_id, position'),
    db.prepare('SELECT * FROM option_groups WHERE archived = 0 ORDER BY sort, name'),
    db.prepare('SELECT * FROM options WHERE archived = 0 ORDER BY sort, name'),
    db
      .prepare(`SELECT i.product_id FROM orders o JOIN order_items i ON i.order_id = o.id
                WHERE o.business_day >= ? AND o.status <> 'cancelled'
                GROUP BY i.product_id ORDER BY SUM(i.qty) DESC, i.product_id LIMIT 12`)
      .bind(since),
    db.prepare('SELECT id, name, kind, seats, sort, x, z FROM shop_tables WHERE archived = 0 ORDER BY sort, id'),
    db.prepare('SELECT day, depart, departed_at departedAt, returned_at returnedAt FROM delivery_rounds WHERE day >= ?')
      .bind(businessDay(new Date(now.getTime() - 86400000), '00:00')),
  ]);
  const groupIds = new Map<string, string[]>();
  for (const l of rows<{ product_id: string; group_id: string }>(links)) groupIds.set(l.product_id, [...(groupIds.get(l.product_id) ?? []), l.group_id]);
  return {
    settings: toSettings(rows<Parameters<typeof toSettings>[0]>(settings)[0]!),
    devices: rows<Parameters<typeof toDevice>[0]>(devices).map(toDevice),
    categories: rows<CategoryRow>(categories).map((r) => ({ id: r.id, name: r.name, sort: r.sort })),
    products: rows<ProductRow>(products).map((r) => ({
      id: r.id, categoryId: r.category_id, name: r.name, price: r.price, soldOut: r.sold_out === 1, imageId: r.image_id, sort: r.sort,
      optionGroupIds: groupIds.get(r.id) ?? [], ...(r.detail && { detail: r.detail }), ...(r.badge && { badge: r.badge }),
    })),
    optionGroups: rows<GroupRow>(groups).map((r) => ({
      id: r.id, name: r.name, required: r.required === 1, maxSelect: r.max_select, defaultOptionIds: JSON.parse(r.default_option_ids), sort: r.sort,
    })),
    options: rows<OptionRow>(options).map((r) => ({
      id: r.id, groupId: r.group_id, name: r.name, priceDelta: r.price_delta, soldOut: r.sold_out === 1, sort: r.sort,
    })),
    bestSellers: rows<{ product_id: string }>(best).map((r) => r.product_id),
    tables: rows<ShopTable>(tables),
    rounds: rows<RoundRow>(rounds),
    serverNow: now.toISOString(),
  };
}

const MAX_IMAGE = 100 * 1024;

/** รับเฉพาะ WebP และ JPEG โดยดูจากเนื้อไฟล์ ไม่เชื่อชนิดที่ส่งมา */
export function imageType(b: Uint8Array): string | null {
  const text = (from: number, to: number) => String.fromCharCode(...b.slice(from, to));
  if (text(0, 4) === 'RIFF' && text(8, 12) === 'WEBP') return 'image/webp';
  return b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff ? 'image/jpeg' : null;
}

export async function saveImage(db: D1Database, imageId: string, data: ArrayBuffer) {
  const type = imageType(new Uint8Array(data));
  if (!type || data.byteLength > MAX_IMAGE) throw new Refused('BAD_IMAGE', 400);
  await db.prepare('INSERT INTO images (id, type, data) VALUES (?, ?, ?) ON CONFLICT (id) DO UPDATE SET type = excluded.type, data = excluded.data')
    .bind(id.parse(imageId), type, data).run();
}

export async function getImage(db: D1Database, imageId: string): Promise<Response | null> {
  const row = await db.prepare('SELECT type, data FROM images WHERE id = ?').bind(imageId).first<{ type: string; data: number[] }>();
  if (!row) return null;
  return new Response(new Uint8Array(row.data), {
    headers: { 'content-type': row.type, 'cache-control': 'private, max-age=31536000, immutable', 'x-content-type-options': 'nosniff' },
  });
}
