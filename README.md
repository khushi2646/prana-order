# Prana Order

Orders, the design catalogue and diamond stock for the Prana workshop.
Next.js 16 (App Router) · React 19 · Tailwind v3 · MongoDB (mongoose) · SWR.

## Run locally

```bash
npm install
# .env.local
#   MONGODB_URI=...        (direct shard connection string, not SRV)
#   APP_PASSWORD=...       (the sign-in password)
#   SESSION_SECRET=...     (optional; derived from APP_PASSWORD when missing)
npm run dev
```

`node scripts/seed-dev.mjs` fills a **local** MongoDB with sample orders and ledger entries (it refuses to run against anything that is not localhost).

## How it is put together

- `docs/REVAMP.md` — design system, data layer and conventions. Read it before changing a screen.
- `src/lib/domain.ts` — shared types and rules (canonical stone sizes, stock matching, order closing).
- `src/lib/client.ts` — data hooks; all screens read through one cached layer.
- `src/components/ui` — buttons, inputs, drawers, dialogs, toasts. `src/components/domain` — stone inputs, product picker, badges.
- `src/proxy.ts` — everything except `/login` needs a signed session cookie.

## December 2026 data migration

Stone sizes are stored in one format (two decimals, longer side first except round) and orders carry an open/closed status.
New writes already follow this. Existing records need the one-off script:

```bash
node scripts/migrate-2026-12.mjs            # dry run: shows what would change and stock totals before/after
node scripts/migrate-2026-12.mjs --apply    # writes; saves a JSON backup of the ledger first
```

It stops without writing if stock totals would change. The app compares sizes in the canonical form either way, so it works before and after the migration.
