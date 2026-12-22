# Prana Order — rebuild guide (read fully before writing code)

Next.js 16 (App Router, `src/proxy.ts` replaces middleware), React 19, Tailwind **v3** (stays v3), MongoDB via mongoose, SWR.
AGENTS.md: this Next.js has breaking changes; if unsure about an API read `node_modules/next/dist/docs/`.
The live site is in daily use. Stored field names and shapes must not change; anything new is additive and optional.
The old screens are on git branch `main`: read the old version of a file with `git show "main:src/app/(main)/orders/page.tsx"`.
**Every capability of the old screen must still exist** unless the change brief removes it.

## Design system — shadcn/ui on Tailwind v4

The UI is **shadcn/ui** (Radix base, "Nova" compact style, neutral colour) on **Tailwind CSS v4**. There is no `tailwind.config.js`: the theme lives in `src/app/globals.css` (`@theme`).

**Where things are**
- `src/components/ui/*.tsx` — shadcn components exactly as the CLI generated them (button, input, input-group, textarea, native-select, select, checkbox, radio-group, switch, label, field, badge, card, tabs, toggle, toggle-group, table, dialog, alert-dialog, sheet, popover, hover-card, dropdown-menu, command, tooltip, sonner, skeleton, spinner, progress, separator, scroll-area, collapsible, breadcrumb, empty, alert, item, kbd, button-group, chart, sidebar). Import each from its own file: `import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'`. Read the file for its parts and props. A component that is missing can be added with `npx shadcn@latest add <name>` (ask the lead; do not run it while others are working).
- `src/components/kit` — the app's own compositions of those components, with app defaults: `Button` (variant primary|secondary|ghost|soft|danger|danger-ghost, size xs|sm|md|lg, loading, icon), `IconButton` (label → tooltip), `LinkButton`, `Input` (size, invalid, prefix, suffix), `Textarea`, `Select` (native), `Field`, `Checkbox`, `Switch`, `Badge` (tone), `Chip`, `Kbd`, `Tip`, `Card` (flat panel), `SectionTitle`, `Page`, `Tabs` (line tabs from a list), `Segmented`, `Stat`, `Data`, `Skeleton`, `Spinner`, `EmptyState`, `ErrorNote`, `Progress`, `Drawer` (Sheet), `Modal` (Dialog), `confirm()` (AlertDialog), `toast` (Sonner), `Popover` (anchored), `Menu` (DropdownMenu from an item list), `Combobox` (free-text type-ahead). Import from `@/components/kit`.
- Rule of thumb: use the kit for buttons, fields, drawers, confirm and toast (they carry behaviour the app relies on); use shadcn components directly for structure — **Table** for every data table, **Card** (+ CardHeader/CardTitle/CardAction/CardContent/CardFooter) for panels, **Tabs**, **ToggleGroup**, **DropdownMenu**, **Popover**, **HoverCard**, **Tooltip**, **ScrollArea**, **Separator**, **Collapsible**, **Empty**, **Item**, **Chart** (Recharts wrapper: `ChartContainer`, `ChartTooltip`, `ChartTooltipContent`, colours `var(--chart-1…5)`), **Command** for pick lists. Do not hand-build something a shadcn component already does, and do not create a second button/input/dialog style.
- `cn` from `@/lib/cn` merges classes (later class wins), so `className` overrides work.

**Look: clean, modern, minimal, built for speed of work.** Keep only the logo from the earlier look.
- Monochrome. White page, white cards separated by 1px borders, near-black text and primary actions. No shadows on resting cards, no tinted card backgrounds, no gradients, no serif.
- Colour only where it carries meaning: stage (violet/info/warn/gold/ok tones), product status, late (`danger`), due today (`warn`), in stock (`ok`). Never decorative.
- Type: Geist + Geist Mono (`code`). Page title 15px semibold in a 52px bar (done by `<Page>`). Card titles `text-sm font-semibold`. Body `text-sm`. Small labels `text-xs font-medium text-muted-foreground`, sentence case.
- Density: 32px controls (`h-8`), 28px in toolbars and tables (`sm`), 40px table rows, 16px card padding, 12–16px gaps. shadcn `Card` defaults to roomy spacing: pass `className="gap-0 py-0"` and pad the parts yourself, or use the kit `Card`.
- Product images are the most visual thing in the app: show them wherever a product or order line appears (`Thumb`), white tile, 1px border, `object-contain`.
- Show the information people need to decide, in place: due date and days left, stage, quantities, gold, stone totals, stock cover.

**Colours (never hex, never `gray-*`/`red-*`)**
- shadcn names: `bg-background` `text-foreground` `bg-card` `bg-popover` `bg-muted` `text-muted-foreground` `bg-accent` `bg-primary` `text-primary-foreground` `bg-secondary` `border-border` (the default for every `border`) `border-input` `ring-ring` `text-destructive` `bg-sidebar`.
- App aliases of the same variables, used throughout existing code and fine to keep: `bg-canvas` = background, `bg-surface` = card, `bg-raised` = popover, `bg-sunken` = muted, `border-line` = border, `border-line-strong`, `text-ink` = foreground, `text-ink-2` (secondary text), `text-ink-3` = muted-foreground, `brand` = primary.
- Meaning colours, each with `-soft`: `ok` `warn` `danger` `info` `violet` `gold`. Opacity modifiers work (`bg-danger/10`).
- Dark theme is the `.dark` class on `<html>` (next-themes); use the `dark:` variant only when a token cannot express it.

**Type scale** (denser than Tailwind's default, set in the theme): `text-2xs` 11 · `text-xs` 12 · `text-sm` 13 · `text-base` 14 · `text-md` 15. Numbers: `num`. Codes: `code`.

**Tailwind v4 notes**: `size-4` for width+height; important is a suffix (`text-xs!`); `outline-hidden` replaces `outline-none` for hiding outlines; `shadow-xs`/`rounded-xs` are the smallest steps; CSS variables in classes are `w-(--my-var)`; `shadow-pop` (popovers), `shadow-lift` (dragged things) are app shadows.
- Helper classes still defined for raw elements: `control` (+`-sm`), `label`, `card`, `table`, `skeleton`, `eyebrow`. Replace them with the components when you touch that code.
- Icons: `lucide-react`, 14–16px, stroke 1.75, muted unless active.
- Phone: 48px top bar and a 56px tab bar at the bottom (the shell pads `<main>` for both). Anything fixed to the bottom must sit above the tab bar: `bottom-16 md:bottom-4`.
- The home screen (`src/app/(main)/page.tsx`) is the reference for cards, headers, rows and density.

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
6. (Dropped by the owner.) Do not rework how the combined diamond requirement / stock check is calculated beyond what your assignment lists.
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

- Edit ONLY the files in your assignment. Shared files (`src/components/ui/**`, `src/components/kit/**`, `src/components/domain/**`, `src/hooks/**`, `src/components/shell/**`, `src/lib/**`, `src/models/**`, `globals.css`, `components.json`, layouts) are read-only;
  if something is missing, build it inside your own folder and say so in your report.
- Do NOT run `next build`, do not restart or kill the dev server, do not `git commit`/`git checkout`/`git stash`, do not touch `.env*`, do not install packages.
- A dev server is running at http://localhost:3100 (password `prana-local`) on a local database with sample data (216 products, 14 orders, 122 ledger entries). It hot-reloads.
- Check your work: `npx tsc --noEmit 2>&1 | grep "<your paths>"` and `npx eslint <your files>`; other builders' files may be mid-edit, ignore their errors.
- LOOK at your screens. Screenshot tool (logs in for you):
  `node /private/tmp/claude-501/s/984504977451/scratchpad/shoot.mjs <outDir> 1440 900 "/orders|orders" "/orders?view=board|board|full"` → `<outDir>/<name>.png`, then open the PNG with the Read tool.
  Use your own outDir under `/private/tmp/claude-501/s/984504977451/scratchpad/shots-<yourname>/` (create it). Also check `390 844`. It prints browser console errors; fix them.
  For interactions (open a drawer, type, click) write a small Playwright script of your own next to it, modelled on shoot.mjs (same `executablePath`).
- Finish with a short report: what you built, what you could not verify, anything you needed from shared code, and any open question for the owner.
