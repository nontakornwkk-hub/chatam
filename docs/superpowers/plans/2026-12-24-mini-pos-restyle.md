# Mini POS Restyle Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Restyle the six working screens to the Mini POS design without changing behaviour or data.

**Architecture:** Colours and shared classes live in `src/index.css`; most screens change through them. Three screens change structure: the day's bills, members and settings.

**Tech Stack:** React 19, Tailwind 4, Vitest, Playwright, `@fontsource/prompt`.

**Spec:** docs/superpowers/specs/2026-12-24-mini-pos-restyle-design.md

## Global Constraints

- Colours: canvas `#FFFFFF`, panel `#F4F4F2`, ink and rail `#111111`, brand `#F28A3C`, brand-tint `#FBD9BC`.
- Touch targets at least 48px, main actions 56px, text at least 14px.
- No server, migration, pricing or point-rule change. No control without a working action.
- Tab names stay: ขาย คิว เมนู สมาชิก ยอดขาย ตั้งค่า.

## Review Focus

- A long Thai menu name on a narrow card: wraps, never covers the price.
- A sold-out product: still says หมด and cannot be tapped.
- Switching settings category with unsaved text: the text is still there on return.
- The selected bill or member changes or disappears after an action: the detail follows the fresh data.
- Phone width: detail opens over the list with a way back.

### Task 1: Theme, font and shell

**Files:** `src/index.css`, `src/features/shell/{NavRail,SyncBadge}.tsx`, `index.html`, `public/manifest.webmanifest`

**Produces:** colour `panel`; utilities `card` (panel background, 28px radius), `chip` (ink when pressed), `on-dark` buttons `btn-ghost`.

- [ ] Set the tokens and utilities, import Prompt 400/500/600/700 Thai and Latin
- [ ] `npm run check` passes, commit

### Task 2: Sell screen

**Files:** create `src/ui/pastel.ts`, `src/ui/pastel.test.ts`, `src/ui/MenuArt.tsx`; modify `src/ui/ProductPhoto.tsx`, `src/features/sell/{SellScreen,CartPanel}.tsx`, `src/features/members/parts.tsx`

**Produces:** `pastelOf(id: string): string` (stable per id, one of the design's pastels); `isDrink(categoryName: string | undefined): boolean`; `<MenuArt drink className />`

- [ ] Test: `pastelOf('a') === pastelOf('a')`; `isDrink('กาแฟ')` and `isDrink('เครื่องดื่ม')` true; `isDrink('ของทานเล่น')` and `isDrink(undefined)` false
- [ ] Implement, restyle cards and the black bill panel; existing sell tests pass unchanged, commit

### Task 3: Queue and the day's bills

**Files:** `src/features/queue/{OrderCard,PrepPanel,QueueScreen,OrderHistory}.tsx`, `src/features/queue/OrderHistory.test.tsx`, `src/features/sell/Receipt.tsx`, `e2e/queue.spec.ts`

- [ ] Test: totals leave cancelled bills out; choosing a bill shows its receipt; reopening it updates the detail
- [ ] Implement, queue tests pass unchanged, commit

### Task 4: Menu, members, reports, settings

**Files:** `src/features/menu/MenuScreen.tsx`, `src/features/members/MembersScreen.tsx`, `src/features/reports/ReportScreen.tsx`, `src/features/settings/SettingsScreen.tsx`, `src/features/settings/SettingsScreen.test.tsx`, `e2e/{members,menu}.spec.ts`

- [ ] Test: shop name typed, category switched away and back, text still there
- [ ] Implement, commit

### Task 5: Verify and document

- [ ] `npm run check`, `npm run e2e`
- [ ] Look at 1280, 768 and 390 wide in the running app at http://127.0.0.1:5173
- [ ] Rewrite `docs/ui-style.md` for the new look, commit
