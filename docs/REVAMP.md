# Prana Order — rebuild guide (read fully before writing code)

Next.js 16 (App Router, `src/proxy.ts` replaces middleware), React 19, Tailwind **v3** (stays v3), MongoDB via mongoose, SWR.
AGENTS.md: this Next.js has breaking changes; if unsure about an API read `node_modules/next/dist/docs/`.
The live site is in daily use. Stored field names and shapes must not change; anything new is additive and optional.
The old screens are on git branch `main`: read the old version of a file with `git show "main:src/app/(main)/orders/page.tsx"`.
**Every capability of the old screen must still exist** unless the change brief removes it.

## Design system — the only way to style things

Colours are CSS-variable tokens (light + dark themes). Use ONLY these Tailwind classes, never hex values, never `gray-*`/`red-*` etc.:
`bg-canvas` (page) · `bg-surface` (cards) · `bg-raised` (popovers) · `bg-sunken` (wells, table heads, hover) · `border-line` / `border-line-strong`
· text `text-ink` / `text-ink-2` (secondary) / `text-ink-3` (muted) · `brand` (+ `brand-strong`, `brand-soft`, `text-brand-on`) · `gold`/`gold-soft`
· `ok` `warn` `danger` `info` `violet` each with `-soft`. Opacity modifiers work (`bg-brand/10`).
Type scale: `text-2xs` 11 · `text-xs` 12 · `text-sm` 13 · `text-base` 14 (default) · `text-md` 15. Page titles use `font-display` (done by `<Page>`).
Numbers: add `num` (tabular). Codes (design numbers, order ids): `code`. Helpers in globals.css: `card`, `eyebrow`, `label`, `control`, `table` (+ `th`, `td`, `.r`), `skeleton`.
Shadows `shadow-card|lift|pop`; radius `rounded-md|lg|xl`; animations `animate-fade-in|rise-in|pop-in`.
Density: compact and calm. 14px body, 36px controls (`size="sm"` = 28px inside tables), 16px card padding, 12–16px gaps. No giant paddings, no emoji, no gradients.
Icons: `lucide-react`, 16px (`h-4 w-4`), stroke default.

### `@/components/ui`
`Button` (variant primary|secondary|ghost|soft|danger|danger-ghost, size xs|sm|md|lg, loading, icon) · `IconButton` (label required) · `LinkButton`
· `Input` (size, invalid, prefix, suffix) · `Textarea` · `Select` (options, placeholder) · `Field` (label, hint, error, required) · `Checkbox` · `Switch`
· `Combobox` (type-ahead; options strings or {value,label,hint,keywords}; allowCustom, onCreate, onPick, transform)
· `Badge` (tone) · `Chip` (filter pill, active, count) · `Kbd` · `Card` · `SectionTitle` · `Page` (title, subtitle, back, actions, tabs, width) · `Tabs` · `Segmented`
· `Stat` · `Data` · `Skeleton` · `Spinner` · `EmptyState` · `ErrorNote` · `Progress`
· `Drawer` (open,onClose,title,subtitle,footer,width,onSubmit → ⌘↵ submits) · `Modal` · `confirm({title,message,danger,confirmLabel,askPassword})` (promise) · `toast.success|info|error(msg, {label,onClick})` · `Popover` · `Menu`
Read the source in `src/components/ui/*.tsx` for exact props. Do not create a second button/input/modal style.

### `@/components/domain`
`Thumb` (image from Drive/Cloudinary link, lazy) · `StageBadge` `StatusBadge` `OrderTypeBadge` `UrgentBadge` `ClosedBadge` `DueLabel` `dueText`
· `ShapeInput` `ColourInput` `StoneSizeInput` (canonicalises on blur) `ProductSizeInput` (list by category + style) `ImageField` (link / upload / drop / paste)
· `StoneLinesEditor` + `cleanStoneLines` + `stoneTotals` (catalogue stone lines; weight auto-fills from the gauge instantly) · `ProductPicker` (instant catalogue search).

## Data — `@/lib/client` (never call `fetch` directly; never `useEffect` + fetch)

Hooks (SWR, shared cache, persisted to localStorage, so screens paint instantly):
`useOrders()` · `useOrder(id)` · `useProducts()` → `{data: ProductLite[], byId, byCode}` (ALL products, light rows: filter/sort/search in the browser, no server round trip)
· `useProduct(id)` (full) · `useProductsFull(ids)` (one batch request) · `useGauge()` · `useLedger()` → `{data, stock: Map, stockList}` · `useCategoryStyles()` · `useCustomShapes()` · `useCustomers()`.
Writes: `await api(url, {method, body})` (throws `ApiError` with a readable message) then update the cache:
`setOrder(order)` (order routes return the updated order) · `dropOrder(id)` · `setProduct(product)` · `dropProduct(id)` · `patchProductLite(id, patch)` · `refresh(keys.ledger, …)` · `mutate`.
Make changes feel instant: update the cache optimistically (`mutate(key, fn, {revalidate:false})`), call the API, on error roll back (`refresh`) and `toast.error(e)`.
Prefetch on hover/focus of anything that navigates: `prefetchOrder(id)`, `prefetchProduct(id)`.
`getPref/setPref` remember last-used values (use them for auto-fill defaults).

`@/lib/domain`: all types (`Order`, `OrderProduct`, `Product`, `ProductLite`, `StoneLine`, `LedgerEntry`, `GaugeEntry`…), `STAGES`, `stageMeta`, `LOOK_SIZES`,
`canonSize` / `parseSize` / `formatSize`, `stockKey`, `buildStock`, `lookupGauge(BySize)`, `imageUrl`, `fmtDate`, `fmtDateShort`, `relDay`, `timeAgo`, `daysFromToday`, `toDateInput`, `todayInput`,
`fmtINR`, `fmtNum`, `fmtCt`, `fmtG`, `plural`, `dueState`, `orderProgress`, `activeProducts`, `shouldBeClosed`, `isOrderClosed`, `goldColoursOf`, `productTitle`, `designNum`, `customersFrom`, `waLink`, `downloadCsv`.
`@/lib/catalog`: `CATEGORY_MAP`, `CATEGORIES`, `sizeOptions(category, style)`, `buildQueueCode`, `prefixDesignNumber`, `PRODUCT_STATUSES`, `STONE_TYPES`, `BASE_SHAPES`, `BASE_COLOURS`, `GOLD_CARATS`, `GOLD_COLOURS`.
Server helpers: `@/lib/http` (`jsonCached`, `fail`, `requirePassword`), `@/lib/normalize` (`normalizeLines`, `normalizeProductBody`, `normalizeOrderProduct`, `normalizeLedgerEntry`, `closeFields`).

## Rules that come from the change brief (22 Dec 2026)

1. **One size format everywhere**: two decimals, longer side first except round (`canonSize`). Normalise before every save and before every compare
   (`stockKey` does it for matching). Never compare raw size strings.
2. Bracelets: size list depends on style (`sizeOptions(category, style)` / `ProductSizeInput`).
5. Products exist in the catalogue before they are ordered: the order "Add product" flow only picks an existing catalogue product, then its version. Vendor pieces stay.
6. **Hands off** the logic of the combined diamond requirement / stock check beyond what is listed for your screen. A list of fixes is still to come.
10. Orders have `status: 'open' | 'closed'` set by the server on every write (`isOrderClosed(order)` in the browser; falls back to working it out on old records).
    Order lines can be `isCancelled`; cancelled lines are ignored by the board, totals and the close rule (`activeProducts`).
Product codes carry a category prefix (`RNG-P0317`). MongoDB connection code stays exactly as it is.

## UX bar

- Fast: no spinners for cached data; skeletons only on a true first load. Search/filter/sort happen in the browser as you type.
- Filters, tabs and search live in the URL query (`useSearchParams` + `router.replace(..., {scroll:false})`) so views are shareable and Back works. Wrap pages that read search params in `<Suspense>`.
- Keyboard: Enter submits, ⌘↵ saves drawers (built in), Esc closes (built in), autofocus the first field, sensible tab order.
- Auto-fill wherever the data already exists; never ask for something the app can work out.
- Every destructive action goes through `confirm()`; prefer an Undo toast when the action is cheap to reverse.
- Empty, loading and error states for every list. Plain-sentence errors.
- Works at 390px wide (phone) and 1440px. Tables scroll horizontally inside their card on phones, or collapse to cards.
- Copy: plain, short, sentence case. Say "Order received", not internal keys.

## Working agreement for parallel builders

- Edit ONLY the files in your assignment. Shared files (`src/components/ui/**`, `src/components/domain/**`, `src/components/shell/**`, `src/lib/**`, `src/models/**`, `globals.css`, `tailwind.config.js`, layouts) are read-only;
  if something is missing, build it inside your own folder and say so in your report.
- Do NOT run `next build`, do not restart or kill the dev server, do not `git commit`/`git checkout`/`git stash`, do not touch `.env*`, do not install packages.
- A dev server is running at http://localhost:3100 (password `prana-local`) on a local database with sample data (216 products, 14 orders, 122 ledger entries). It hot-reloads.
- Check your work: `npx tsc --noEmit 2>&1 | grep "<your paths>"` and `npx eslint <your files>`; other builders' files may be mid-edit, ignore their errors.
- LOOK at your screens. Screenshot tool (logs in for you):
  `node /private/tmp/claude-501/s/984504977451/scratchpad/shoot.mjs <outDir> 1440 900 "/orders|orders" "/orders?view=board|board|full"` → `<outDir>/<name>.png`, then open the PNG with the Read tool.
  Use your own outDir under `/private/tmp/claude-501/s/984504977451/scratchpad/shots-<yourname>/` (create it). Also check `390 844`. It prints browser console errors; fix them.
  For interactions (open a drawer, type, click) write a small Playwright script of your own next to it, modelled on shoot.mjs (same `executablePath`).
- Finish with a short report: what you built, what you could not verify, anything you needed from shared code, and any open question for the owner.
