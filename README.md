# Rifa Viva

Live, provably fair raffles. Every participant sees the board update in real time, and the final draw can be verified by anyone from their own browser.

Built for a Supabase hackathon. Supabase is the whole backend.

## Supabase services used

| Service | Where |
|---|---|
| Postgres + Row Level Security | `supabase/schema.sql` — public read, zero direct writes |
| Database functions (RPC) | `create_raffle`, `reserve_ticket`, `set_ticket_status`, `draw_raffle` |
| Realtime: Postgres Changes | the board updates on every device when a number is taken or paid |
| Realtime: Presence | "N people watching" counter |

## How the draw is provably fair

1. When a raffle is created, the database generates a secret `seed` and publishes `seed_hash = sha256(seed)`. That hash is visible to everyone from the start, so the organizer cannot change the seed later.
2. At draw time, the pool is the sorted list of paid numbers. For spins `i = 0, 1, 2`, the database computes `sha256(seed + ":" + pool + ":" + i)`, takes the first 8 hex characters as a number, and uses it modulo the remaining pool size to pick one number. Spins 0 and 1 are eliminated ("al agua"); spin 2 is the winner.
3. After the draw, the `seed` is revealed. The app recomputes the same formula with Web Crypto in the browser and shows whether it matches.

## Organizer features

- **Mis rifas** (`#/admin`): every raffle created from this device, with progress, link, edit and delete.
- **Editar rifa**: name, prize, description, prize photo, ticket price, organizer WhatsApp, active/finished.
- **Gestor de números**: search by name, phone or number; filter free / reserved / paid; assign a buyer (alias, full name, phone) to any number; confirm payments; free a number.
- **Privacy by design**: the board only shows an alias. Full names and phones live in `ticket_contacts`, a table with RLS enabled and no policies, readable only through the organizer RPC `admin_tickets`.
- **WhatsApp**: buyers can notify the organizer after reserving; the organizer can message each buyer from the manager.

## Run it

1. Create a Supabase project and run `supabase/schema.sql` in the SQL Editor, then `supabase/migrations/002_organizer_features.sql`.
2. Create `.env.local` with the project URL and anon key (Project Settings → API):

   ```
   VITE_SUPABASE_URL=https://xxxx.supabase.co
   VITE_SUPABASE_ANON_KEY=eyJ...
   ```

3. `pnpm install && pnpm dev`

## Deploy

Static Vite build (`pnpm build` → `dist/`). On Vercel: import the repo, framework "Vite", and add the two `VITE_*` variables above as environment variables. Hash routing means no rewrite rules are needed.
