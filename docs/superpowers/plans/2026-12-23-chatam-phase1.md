# ChaTam Phase 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**สรุปสำหรับเจ้าของร้าน:** แผนนี้มี 10 งาน งานที่ 1–9 สร้างและทดสอบในเครื่องนี้ทั้งหมด ไม่ต้องสมัครหรือจ่ายอะไร งานที่ 10 คือเปิดใช้จริงบน Cloudflare ซึ่งจะแจ้งราคาและขออนุญาตก่อน

**Goal:** A solo drinks-shop owner can sell at the counter, work one queue, see daily sales, and keep selling for cash when the internet drops.

**Architecture:** A Vite React single-page app served by one Cloudflare Worker, with a Hono API over D1. Every order change is an operation with a client-generated UUID, written to an IndexedDB outbox and then applied idempotently by the Worker in one D1 `batch()`, which is atomic. The client and Worker share the same domain code. Cloudflare Access guards the whole owner Worker; later customer pages get a separate public Worker on the same D1 database.

**Tech Stack:** Vite 8, React 19, TypeScript, Tailwind 4, Hono 5, Cloudflare Workers + D1, Wrangler 4, `@cloudflare/vite-plugin`, Dexie 4, qrcode, zod 4, Vitest with `@cloudflare/vitest-plugin`, Testing Library, Playwright. Install the Vitest version that the Cloudflare plugin's peer range names, and a TypeScript version `typescript-eslint` supports.

**Spec:** `docs/superpowers/specs/2026-12-23-chatam-pos-design.md` (sections 4, 5, 8–11)

## Global Constraints

- Money is an integer number of satang everywhere; format only at display.
- Business timezone is `Asia/Bangkok`; default day cutoff `04:00`, configurable.
- Queue prefixes: `A` main device, `B` other owner devices. `T` and `D` are reserved for later phases. Numbers restart each business day and are padded to 3 digits (`A001`).
- Queue wait colours change at 5 and 10 minutes by default, configurable.
- Only the main device sells offline, and only for cash.
- Bills are never deleted. Orders snapshot product and option names and prices.
- UI text is Thai. Tap targets are at least 48px; queue item text is at least 20px.
- No VAT and no "ใบกำกับภาษี" wording on receipts.
- No staff accounts, stock, loyalty, printing, table QR or delivery screens in this phase.
- Everything through Task 9 runs locally with Wrangler's local D1. Never pass `--remote`, log in to Cloudflare, or deploy before Task 10.
- No secret is committed; `.dev.vars.example` lists names only.
- D1 has no row-level security and no interactive transactions: every API route checks the owner, and every multi-statement write is one `batch()`.
- Free-plan budget: 100,000 requests, 5 million rows read and 100,000 rows written a day, 10 ms CPU per request. Poll only while the page is visible, and index every column a query filters on.
- Unit, database, lint and type checks run at the same time through `npm run check`; Playwright uses at most 3 workers, each with its own database.

## Review Focus

1. Double-tapping the pay button: exactly one bill is created (Task 6).
2. The tablet clock is ahead of real time: the sale must not land on a future business day (Task 3).
3. A product becomes sold out or changes price while in the cart or a held bill: the owner is told and chooses, never silently charged a different price (Task 6).
4. The login expires while offline bills are waiting: the bills stay on the device and send after signing in again (Task 5).
5. ChaTam is open in two tabs: no duplicate bill and no reused queue number (Task 5).

## File Structure

| Path | Responsibility |
|---|---|
| `src/domain/money.ts`, `cart.ts` | Formatting, pricing, discounts, change (shared with the Worker) |
| `src/domain/order.ts`, `business-day.ts`, `promptpay.ts` | Order rules, business day, PromptPay payload |
| `migrations/0001_phase1.sql` | D1 tables, constraints and indexes |
| `worker/index.ts`, `worker/auth.ts` | Hono app, routing, owner check |
| `worker/{catalog,orders,reports,settings}.ts` | D1 queries, one file per area |
| `src/backend/types.ts`, `index.ts` | `Backend` interface and its HTTP implementation |
| `src/local/db.ts`, `outbox.ts`, `sync.ts`, `queue-number.ts` | IndexedDB, outbox, sending, numbering |
| `src/features/{auth,menu,sell,queue,reports,settings,shell}/` | One folder per screen |
| `src/App.tsx` | Single-page shell with tabs |
| `public/sw.js`, `public/manifest.webmanifest` | Offline shell and install |
| `tests/worker/`, `e2e/` | Worker and D1 tests, browser tests; unit tests sit beside their source |
| `wrangler.jsonc` | Worker, assets and D1 binding |

---

### Task 1: Project scaffold and pricing

**Files:** Create the scaffold, `src/domain/money.ts`, `src/domain/cart.ts`, `src/domain/cart.test.ts`, `vitest.config.ts`, `wrangler.jsonc`, `.dev.vars.example`

**Interfaces — Produces:**
```ts
type Satang = number;
formatBaht(v: Satang): string;                 // 5500 -> "55", 5550 -> "55.50", 120000 -> "1,200"
type CartOption = { optionId: string; groupName: string; name: string; priceDelta: Satang };
type CartLine = { id: string; productId: string; name: string; unitPrice: Satang; options: CartOption[]; qty: number; note: string };
type Discount = { kind: 'baht'; value: Satang } | { kind: 'percent'; value: number } | null;
lineTotal(line: CartLine): Satang;
priceCart(lines: CartLine[], discount: Discount): { subtotal: Satang; discount: Satang; total: Satang };
changeDue(total: Satang, received: Satang): Satang | null;   // null when not enough
```

- [ ] **Step 1:** Commit the existing `docs/` on `main`, then create branch `phase-1`.
- [ ] **Step 2:** Create `package.json` by hand with the name `chatam` (npm rejects the capitals in `ChaTam`), then the Vite React app, Tailwind, ESLint, a strict `tsconfig.json`, `.gitignore` (`node_modules`, `dist`, `.wrangler`, `.dev.vars`) and `wrangler.jsonc` with a D1 binding `DB`, a placeholder database id, SPA fallback for assets, and the Worker running first for `/api/*` and `/auth/*`.
- [ ] **Step 3:** Add the stack's libraries plus `concurrently`, `jsdom`, `fake-indexeddb`. Vitest has two projects: `unit` (jsdom, `src/`) and `worker` (Cloudflare plugin, `tests/worker/`). Scripts: `dev` = `vite`, `build` = `vite build`, `test` = `vitest run`, `typecheck` = `tsc --noEmit`, `lint` = `eslint .`, `check` = those three through `concurrently --kill-others-on-fail=false`, `e2e` = `playwright test`.
- [ ] **Step 4: Write the failing tests**
```ts
const tea = { id:'l1', productId:'p1', name:'ชาไทย', unitPrice:4500, qty:2, note:'',
  options:[{ optionId:'o1', groupName:'ท็อปปิ้ง', name:'ไข่มุก', priceDelta:1000 }] };
expect(lineTotal(tea)).toBe(11000);
expect(priceCart([tea], null)).toEqual({ subtotal:11000, discount:0, total:11000 });
expect(priceCart([tea], { kind:'baht', value:2000 }).total).toBe(9000);
expect(priceCart([{ ...tea, qty:1 }], { kind:'percent', value:10 })).toEqual({ subtotal:5500, discount:600, total:4900 }); // 5.50 rounds to 6 baht
expect(priceCart([tea], { kind:'baht', value:99900 }).total).toBe(0);
expect(priceCart([], null).total).toBe(0);
expect(changeDue(5500, 10000)).toBe(4500);
expect(changeDue(5500, 5500)).toBe(0);
expect(changeDue(5500, 5000)).toBeNull();
expect([5500,5550,120000].map(formatBaht)).toEqual(['55','55.50','1,200']);
```
- [ ] **Step 5:** Run `npx vitest run src/domain`. Expected: FAIL, modules not found.
- [ ] **Step 6:** Implement. Percent discounts round half-up to a whole baht; any discount is capped at the subtotal.
- [ ] **Step 7:** Run `npm run check`. Expected: all three pass. Commit `feat: scaffold app and pricing`.

### Task 2: Order rules, business day and PromptPay

**Files:** Create `src/domain/order.ts`, `business-day.ts`, `promptpay.ts` and a `.test.ts` for each

**Interfaces — Produces:**
```ts
type OrderStatus = 'waiting' | 'done' | 'cancelled';
type PayMethod = 'cash' | 'promptpay';
type ServiceType = 'dine_in' | 'takeaway';
type Order = { id: string; queueNo: string; businessDay: string; source: 'counter'; service: ServiceType; status: OrderStatus;
  lines: CartLine[]; note: string; subtotal: Satang; discount: Satang; total: Satang; payMethod: PayMethod;
  received: Satang | null; createdAt: string; doneAt: string | null; cancelReason: string | null };
canMove(from: OrderStatus, to: OrderStatus): boolean;
waitLevel(createdAt: string, now: Date, warnMin: number, lateMin: number): 'ok' | 'warn' | 'late';
formatQueueNo(prefix: 'A' | 'B', n: number): string;
businessDay(at: Date, cutoff: string): string;            // 'YYYY-MM-DD'
promptPayPayload(id: string, amount: Satang): string;     // throws on invalid id or amount <= 0
```

- [ ] **Step 1: Write the failing tests**
```ts
// order: allowed waiting->done, done->waiting, waiting->cancelled, done->cancelled; all others false
expect(canMove('done','waiting')).toBe(true);
expect(canMove('cancelled','waiting')).toBe(false);
expect(formatQueueNo('A', 7)).toBe('A007');
// waitLevel with 5/10: 4m59s 'ok', 5m 'warn', 10m 'late'
expect(businessDay(new Date('2026-12-23T20:59:00Z'), '04:00')).toBe('2026-12-23'); // 03:59 Bangkok on the 24th
expect(businessDay(new Date('2026-12-23T21:00:00Z'), '04:00')).toBe('2026-12-24');
expect(promptPayPayload('089-999-9999', 5500)).toBe(
  '00020101021229370016A000000677010111011300668999999995802TH5303764540555.006304B4BA');
expect(promptPayPayload('1234567890123', 12050)).toBe(
  '00020101021229370016A000000677010111021312345678901235802TH53037645406120.5063043E0A');
expect(() => promptPayPayload('12345', 5500)).toThrow();
expect(() => promptPayPayload('0899999999', 0)).toThrow();
```
- [ ] **Step 2:** Run `npx vitest run src/domain`. Expected: the new files FAIL.
- [ ] **Step 3:** Implement. The payload is EMVCo TLV with CRC-16/CCITT-FALSE (poly `0x1021`, init `0xFFFF`). Accept a 10-digit mobile number starting with 0 or a 13-digit national/tax ID.
- [ ] **Step 4:** Run `npm run check`. Expected: pass. Commit `feat: order rules, business day and PromptPay`.

### Task 3: D1 schema and order API

**Files:** Create `migrations/0001_phase1.sql`, `migrations-dev/seed.sql`, `worker/index.ts`, `worker/auth.ts`, `worker/catalog.ts`, `worker/orders.ts`, `worker/reports.ts`, `worker/settings.ts`; tests `tests/worker/{orders,access,reports}.test.ts`

**Interfaces:**
- Consumes: `Order`, `priceCart`, `canMove`, `businessDay`, `formatQueueNo` from Tasks 1 and 2.
- Produces tables: `settings` (single row: `shop_name, promptpay_id, day_cutoff, warn_min, late_min, queue_version`), `devices` (at most one `is_main`, by partial unique index), `categories`, `products`, `option_groups` (`required, max_select, default_option_ids`), `options`, `product_option_groups`, `images` (WebP blob, 100 KB limit), `orders`, `order_items`, `order_item_options`, `payments` (`kind sale|refund, method, amount, business_day`, one refund per order by partial unique index), `applied_ops` (`op_id` primary key).
- Produces `POST /api/rpc/:fn`, JSON in and out, camelCase:

| `fn` | Behaviour |
|---|---|
| `get_bootstrap` | `{ settings, devices, categories, products, optionGroups, options, bestSellers, serverNow }`; archived rows excluded; `bestSellers` is up to 12 product ids by quantity over 30 days |
| `apply_op` `{ op }` | See op shapes below. Returns `{ applied, duplicate, queueNo, businessDay }` |
| `get_queue_version` | `{ version }`; reads one row; changes with every applied op |
| `get_queue` | Waiting orders plus those done in the last 30 minutes, oldest first |
| `get_order` `{ id }` | One order in the `Order` shape |
| `list_orders` `{ day }` | Every order of a business day, newest first, cancelled included |
| `last_queue_no` `{ prefix, day }` | `{ last }`: highest number used, or 0 |
| `save_catalog` `{ entity, row }` | Upsert by id for `category`, `product`, `optionGroup`, `option`; `archived: true` hides a row |
| `save_settings`, `register_device` `{ id, name }`, `set_main_device` `{ id }` | Owner settings |
| `sales_report` `{ fromDay, toDay }` | `{ net, bills, cash, promptpay, discounts, refunds, products: [{name, qty, amount}], hours: [{hour, amount}] }` |

- Produces `PUT /api/images/:id` and `GET /api/images/:id`. Errors are `{ code }` with 400/409 for refused data, 401 for no owner, 503 for a D1 or quota failure.

```ts
type Op = { opId: string; at: string } & (
  | { kind: 'create_order'; order: Order; deviceId: string }      // order.queueNo '' => server assigns a B number
  | { kind: 'set_status'; orderId: string; status: 'waiting' | 'done' }
  | { kind: 'cancel_order'; orderId: string; reason: string });
ownerEmail(c: Context): string | null;   // worker/auth.ts; null means refuse
```

- [ ] **Step 1:** Configure the `worker` test project to apply `migrations/` with `readD1Migrations` and `applyD1Migrations` to an isolated local D1 per test file.
- [ ] **Step 2: Write the failing tests**, one `it` per line:
  - The same `create_order` op twice gives 1 order and 1 payment; the second returns `duplicate: true`.
  - Two identical ops sent in parallel also give 1 order and 1 payment.
  - A new `opId` with an existing `order.id` also creates nothing.
  - A batch that fails on its last statement leaves no order, item, payment or `applied_ops` row.
  - An order whose `total` differs from its lines minus discount is rejected with `TOTAL_MISMATCH`.
  - An offline cash order keeps its own unit price after the product price changes.
  - `at` one day ahead of the server is stored with the server time and today's business day.
  - `at` two hours in the past is kept.
  - Two orders with an empty `queueNo` sent in parallel get `B001` and `B002`.
  - `set_status` on a cancelled order returns `applied: false` and changes nothing.
  - Cancelling needs a non-empty reason, and records one refund equal to the total even when sent twice with different op ids.
  - A sale yesterday refunded today leaves yesterday's report unchanged and lowers today's `net`.
  - The report excludes other days, and `cash + promptpay = net`.
  - Every route returns 401 with no identity and with a different email; `DEV_OWNER_EMAIL` is ignored when the host is not `localhost` or `127.0.0.1`.
  - A write whose `Origin` is another site, or whose content type is wrong, is refused.
  - A D1 failure returns 503, never 400.
- [ ] **Step 3:** Run `npx vitest run --project worker`. Expected: FAIL, migration missing.
- [ ] **Step 4:** Implement. `ownerEmail` reads the identity Cloudflare Access puts on the request context (`ctx.access`; check the current docs for its exact shape), compares it with the `OWNER_EMAIL` variable, and returns null when either is missing. `apply_op` validates with zod and the shared domain functions, then writes everything in one `batch()` that starts with the `applied_ops` insert; a primary-key conflict means duplicate. Compute a B number inside its insert statement, not in a separate read. Put status conditions in the SQL so a concurrent change cannot slip between the read and the write. Report method totals are sales minus refunds.
- [ ] **Step 5:** Seed 3 categories, 8 drinks, sweetness (0/25/50/100%, required, default 100%), ice (none/less/normal, required, default normal) and toppings (optional, up to 3, includes ไข่มุก +10 baht). ชาไทย is 45 baht. The seed is for local use only.
- [ ] **Step 6:** Run `npm run check`. Expected: pass. Commit `feat: D1 schema and order API`.

### Task 4: API client and sign-in state

**Files:** Create `src/backend/types.ts`, `src/backend/index.ts`, `src/features/auth/AuthGate.tsx`, `src/App.tsx`, `playwright.config.ts`, `e2e/server.ts`; tests `src/backend/index.test.ts`, `e2e/auth.spec.ts`

**Interfaces — Produces:**
```ts
class OfflineError extends Error {}   // network failure, 429, or any 5xx: try again later
class AuthError extends Error {}      // 401, or a redirect to the Access login page
class RejectedError extends Error { code: string }  // 400 or 409: the server refused the data
interface Backend {
  call<T>(fn: string, args?: Record<string, unknown>): Promise<T>;
  uploadImage(id: string, file: Blob): Promise<string>;   // returns the image URL
  onQueueChange(cb: () => void): () => void;
  signIn(): void;                     // full navigation to /auth/start
  signOut(): void;                    // full navigation to /cdn-cgi/access/logout
}
getBackend(): Backend;
```

- [ ] **Step 1: Write the failing tests.** Unit: a failed fetch, 429, 500, 503 and an HTML error page become `OfflineError`; 401 and an opaque redirect become `AuthError`; 409 with `{ code }` becomes `RejectedError`; `onQueueChange` checks the version every 3 seconds, calls back only when it changes, and stops while the page is hidden. E2E: with the local owner set, the tabs `ขาย`, `คิว`, `เมนู`, `ยอดขาย`, `ตั้งค่า` appear; without it, a device that never signed in sees `เข้าสู่ระบบ` and no shop data.
- [ ] **Step 2:** Run `npx vitest run src/backend` and `npx playwright test e2e/auth.spec.ts` at the same time. Expected: FAIL.
- [ ] **Step 3:** Implement. API calls use `redirect: 'manual'` so an expired Access session is not mistaken for lost internet. `GET /auth/start` in the Worker redirects to `/`; Access asks for the login before it is reached. After a successful bootstrap, remember on the device that the owner signed in, so the app opens offline. `e2e/server.ts` gives each Playwright worker its own port, local D1 directory and seed.
- [ ] **Step 4:** Rerun both commands, then `npm run check`. Expected: pass. Commit `feat: API client and sign-in state`.

### Task 5: Local storage, outbox and sync

**Files:** Create `src/local/db.ts`, `outbox.ts`, `sync.ts`, `queue-number.ts` and tests beside them

**Interfaces:**
- Consumes: `Backend`, its three errors, `Op`.
- Produces:
```ts
// Dexie tables: catalog, orders, outbox, heldBills, counters, meta
enqueue(op: Op): Promise<void>;                 // writes the op and the local order change in one transaction
flush(backend: Backend): Promise<{ sent: number; pending: number; failed: number; needsLogin: boolean }>;
nextQueueNo(day: string, serverLast: number | null): Promise<string>;   // main device only
useSyncState(): { online: boolean; pending: number; failed: number; needsLogin: boolean };
refreshCatalog(backend: Backend): Promise<void>;
refreshQueue(backend: Backend): Promise<void>;  // keeps local orders that still have pending ops
```

- [ ] **Step 1: Write the failing tests** using `fake-indexeddb` and a fake `Backend`:
  - Ten orders enqueued while `OfflineError` is thrown stay pending; after recovery all ten send in order.
  - A response lost after the server applied the op is resent with the same `opId`.
  - `RejectedError` marks that op failed, keeps it, and later ops still send.
  - `AuthError` keeps every op, sets `needsLogin`, and sends them after sign-in.
  - Two `flush` calls at once send each op once.
  - Twenty parallel `nextQueueNo` calls return 20 distinct numbers; a new day restarts at `A001`; `serverLast: 12` on an empty device returns `A013`.
  - `refreshQueue` does not undo a local "done" that has not been sent.
- [ ] **Step 2:** Run `npx vitest run src/local`. Expected: FAIL.
- [ ] **Step 3:** Implement. Guard `flush` with `navigator.locks` so tabs share one sender (fall back to an in-memory lock in tests). Flush on enqueue, on `online`, on focus, and every 15 seconds while anything is pending. Call `navigator.storage.persist()` once after sign-in.
- [ ] **Step 4:** Run `npm run check`. Expected: pass. Commit `feat: offline outbox and sync`.

### Task 6: Menu, settings and the sell screen

**Files:** Create `src/features/menu/*`, `src/features/settings/SettingsScreen.tsx`, `src/features/sell/{SellScreen,OptionSheet,CartPanel,PaymentSheet,Receipt}.tsx`, `src/features/sell/use-cart.ts`; tests `src/features/sell/use-cart.test.ts`, `SellScreen.test.tsx`, `e2e/menu.spec.ts`, `e2e/sell.spec.ts`

**Interfaces:**
- Consumes: Tasks 1, 2, 4 and 5.
- Produces: `useCart()` with `{ lines, discount, service, note, add, setQty, remove, hold, resume, clear, issues }`, where `issues` is `{ lineId, kind: 'sold_out' | 'price_changed', newPrice? }[]`; `submitSale(input: { payMethod: PayMethod; received: Satang | null }): Promise<Order>`.

- [ ] **Step 1: Write the failing tests**
  - Required option groups start on their default, and a group past `maxSelect` cannot take another choice.
  - A sold-out product or option is shown as `หมด` and cannot be added.
  - Two quick taps on `พอดี` create one order.
  - A held bill whose product changed price lists an issue, and payment stays disabled until the owner picks `ใช้ราคาใหม่` or `ใช้ราคาเดิม`; a sold-out line must be removed or kept explicitly.
  - Offline on the main device: cash works, and PromptPay is disabled with `ใช้ไม่ได้ตอนไม่มีเน็ต`. Offline on another device: both are disabled with `ขายออฟไลน์ได้เฉพาะเครื่องหลัก`.
  - PromptPay is disabled for a 0 baht total, and when no PromptPay ID is set.
  - E2E: ชาไทย with defaults, exact cash, takes at most 4 taps and reaches the queue; 100 baht received for 55 shows change `45`; held bill survives a reload; editing a price in the menu leaves the earlier receipt unchanged.
- [ ] **Step 2:** Run the unit tests and the two e2e files at the same time. Expected: FAIL.
- [ ] **Step 3:** Implement menu and settings. The menu covers categories, products, option groups, a large sold-out switch for products and options, archive instead of delete, and an optional photo resized in the browser to 400px WebP under 100 KB. Settings cover shop name, PromptPay ID, cutoff, wait minutes, device name, `ตั้งเป็นเครื่องหลัก`, and sign-out. Signing out with unsent bills warns with the count and needs a second confirmation.
- [ ] **Step 4:** Implement selling as in the spec sketch: `bestSellers` first, one-tap `เพิ่ม` in the option sheet, cash buttons `พอดี`, `100`, `500`, `1,000` plus typed entry, and a PromptPay QR with `ได้รับเงินแล้ว`. The order id is created when the payment sheet opens, so a repeat submit reuses it. Held bills stay on the device that held them, and the screen says so. The on-screen receipt is titled `ใบเสร็จรับเงิน`.
- [ ] **Step 5:** Rerun Step 2's commands, then `npm run check`. Expected: pass. Commit `feat: menu, settings and selling`.

### Task 7: Queue

**Files:** Create `src/features/queue/{QueuePanel,OrderCard,CancelDialog,OrderHistory}.tsx`; tests `QueuePanel.test.tsx`, `e2e/queue.spec.ts`

**Interfaces — Consumes:** `enqueue`, `refreshQueue`, `waitLevel`, `canMove`, `Backend.onQueueChange`

- [ ] **Step 1: Write the failing tests**
  - Cards are oldest first and show queue number, cup count, minutes waiting, every option and the note.
  - A card turns `warn` at 5 minutes and `late` at 10 without a reload.
  - `เสร็จ` removes the card in one tap; `ย้อนกลับ` restores it to its original place.
  - Cancelling requires a reason from `ลูกค้าเปลี่ยนใจ`, `ของหมด`, `กดผิด`, `อื่น ๆ` (with text), states the amount to return, and reminds the owner that a transfer must be returned in the bank app.
  - E2E with two browser contexts: an order sold on one appears on the other within 5 seconds, and marking it done clears both. A dropped connection shows `ขาดการเชื่อมต่อ` and the queue reloads on return.
- [ ] **Step 2:** Run both test files at the same time. Expected: FAIL.
- [ ] **Step 3:** Implement. Landscape tablets show selling and the queue side by side; phones show them as two tabs. Undo is available for orders done in the last 30 minutes. `OrderHistory` uses `list_orders` to show the day's bills so a finished order can be reopened, cancelled, or have its receipt shown.
- [ ] **Step 4:** Rerun, then `npm run check`. Expected: pass. Commit `feat: unified queue`.

### Task 8: Sales report

**Files:** Create `src/features/reports/ReportScreen.tsx`, `src/features/reports/csv.ts`; tests `csv.test.ts`, `e2e/reports.spec.ts`

**Interfaces — Produces:** `reportCsv(report: SalesReport): string`

- [ ] **Step 1: Write the failing tests.** The CSV starts with a UTF-8 BOM so Excel shows Thai, quotes commas and double quotes, and prefixes cells starting with `=`, `+`, `-` or `@` with `'` for text columns only. E2E: sell 55 cash and 45 PromptPay, then cancel the 45; the report shows sales net `55`, cash `55`, PromptPay `0`, refunds `45`.
- [ ] **Step 2:** Run both at the same time. Expected: FAIL.
- [ ] **Step 3:** Implement with `วันนี้`, `เมื่อวาน` and a date range, all fields from the spec, and an hourly bar list. While bills are unsent, show `ยังไม่รวม N บิลที่รอส่ง`. Offline, say that the report needs the internet.
- [ ] **Step 4:** Rerun, then `npm run check`. Expected: pass. Commit `feat: sales report`.

### Task 9: Offline app and acceptance

**Files:** Create `public/sw.js`, `public/manifest.webmanifest`, icons, `src/features/shell/{SyncBadge,RegisterServiceWorker}.tsx`, `e2e/offline.spec.ts`, `README.md`

- [ ] **Step 1: Write the failing e2e test** against a production build (`vite build`, then `vite preview` on localhost with local D1): sign in, go offline, **reload**, sell 10 cash bills, see `รอส่ง 10 บิล`, mark one done, go online, see the badge clear, and find exactly 10 bills with 10 different queue numbers and the right total in the report.
- [ ] **Step 2:** Run it. Expected: FAIL at the offline reload.
- [ ] **Step 3:** Implement. The service worker precaches the shell, serves hashed `/assets` cache-first and navigation network-first with the cached shell as fallback, and never handles `/api`, `/auth` or `/cdn-cgi` requests. It must not cache a redirected response, or the Access login page would replace the app. Link the manifest with `crossorigin="use-credentials"` so it loads behind Access. A new version activates only when the owner taps `อัปเดต`. The badge shows offline, pending, failed (with the reason and a retry) and needs-login states.
- [ ] **Step 4:** Write the README in Thai: how to run locally, how to test, and the warning that clearing browser data before bills are sent loses them.
- [ ] **Step 5:** Run `npm run check` and `npm run e2e` at the same time. Expected: all pass. Check the sell and queue screens by eye at 1280×800 and 390×844. Commit `feat: offline app`.

### Task 10: Go live on Cloudflare (needs the owner's permission)

**Files:** Modify `wrangler.jsonc`; create `docs/go-live.md`

- [ ] **Step 1:** Look up current Workers, D1 and Access prices and limits, and whether Access's free plan asks for a payment card. Report them in Thai and **stop for approval** before creating anything. If the owner does not want to add a card, stop and agree another sign-in method first.
- [ ] **Step 2:** The owner creates or signs in to their own Cloudflare account and approves the Wrangler login in the browser.
- [ ] **Step 3:** After approval, create the D1 database with the Asia-Pacific location hint, put its id in `wrangler.jsonc`, and apply `migrations/` with `--remote`. Do not apply the dev seed.
- [ ] **Step 4:** Deploy with the `workers.dev` address and preview URLs disabled. Turn on Access for the whole Worker with one allowed email, the owner's, by one-time code and the longest session offered. Set `OWNER_EMAIL` as a secret, then enable the `workers.dev` address.
- [ ] **Step 5:** Confirm that a private window reaches only the login page, that `/api/rpc/get_bootstrap` without a login returns no data, and that another email is refused.
- [ ] **Step 6:** With the owner, scan a real PromptPay QR in a bank app and check the recipient name and amount before confirming; no transfer is needed. Repeat the offline test on the shop's tablet, and check that signing in again after expiry sends the waiting bills.
- [ ] **Step 7:** Record setup, D1 Time Travel restore (7 days on the free plan) and a monthly `wrangler d1 export` in `docs/go-live.md`. Commit `docs: go-live guide`.
