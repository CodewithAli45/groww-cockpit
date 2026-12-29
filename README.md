# Groww Cockpit

A mobile-first intraday trading cockpit for a single NSE equity trader. It combines a date-based trading plan, previous-day levels, position sizing, a manual trade journal, Groww read-only sync, and a PWA shell — protected by a simple server-side password gate.

> **Manual execution only.** Orders are always placed manually in the Groww mobile app. This project does not submit, modify, or cancel broker orders.

## Highlights

- **Daily dashboard:** balance, today's net P&L, win rate, expectancy, live IST clock, allowed trading window, and daily loss lockout.
- **Pre-trade guardrail:** position size from stop distance + 1% balance risk cap, 5× margin estimate, estimated round-trip charges, breakeven price, and a go/no-go status.
- **Date-based plan:** Nifty bias, editable NSE watchlist levels/plans, discipline score, and end-of-day lesson. Edits autosave to Supabase.
- **Trade journal:** manual entry or edit of imported trades (setup, mistake tag, rule-followed, MAE/MFE, notes, P&L, charges, R multiple) with PDF export.
- **Groww sync (read-only):** reads today's orders, positions, and available margin; pairs completed intraday buy/sell legs and upserts them into the journal.
- **NSE levels refresh:** fetches previous completed daily candles (Yahoo Finance by default) for the watchlist and saves PDH/PDL/PDC while preserving plan/VWAP/notes.
- **Installable PWA:** web manifest, generated icons, production service worker, online/offline indicator, and an offline fallback screen.
- **Password gate + idle lock:** server-side password login, signed `httpOnly` auth cookie, 20-minute inactivity lock, and proxy-protected routes.

## Tech Stack

| Layer | Tech |
| --- | --- |
| Framework | Next.js 16 (App Router, Turbopack) + React 19 |
| Language | TypeScript |
| Styling | Tailwind CSS v4, Lucide icons |
| Data | Supabase Postgres (`@supabase/supabase-js`, `@supabase/ssr`) |
| Broker sync | Groww Trade API REST v1 (server-side route handlers only) |
| Market levels | Yahoo Finance chart endpoint (or custom `NSE_MARKET_DATA_URL`) |
| Testing | Vitest |
| PWA | Web manifest + `public/sw.js` service worker |

## Project Structure

```text
.
├── public/
│   ├── offline.html                 # Offline fallback page (served when navigation fails)
│   └── sw.js                        # Service worker: network-only page nav, caches static assets only
├── src/
│   ├── proxy.ts                     # Next.js proxy (primary auth gate): protects routes, login redirect, sliding idle cookie
│   ├── app/
│   │   ├── layout.tsx               # Root layout; mounts IdleLock
│   │   ├── page.tsx                 # Main cockpit dashboard + journal UI (client component)
│   │   ├── globals.css              # Global styles / theme tokens
│   │   ├── manifest.ts              # PWA web manifest
│   │   ├── icon.tsx                 # Generated app icon
│   │   ├── apple-icon.tsx           # Generated Apple touch icon
│   │   ├── idle-lock.tsx            # Client idle timer (20 min) → logout + redirect to /login
│   │   ├── pwa-controls.tsx         # Install prompt + online/offline status
│   │   ├── theme-toggle.tsx         # Theme toggle control
│   │   ├── login/
│   │   │   ├── page.tsx             # Login page shell
│   │   │   └── login-form.tsx       # Password form (POST /api/auth/login, full-page redirect on success)
│   │   └── api/
│   │       ├── auth/
│   │       │   ├── login/route.ts   # Validates SITE_PASSWORD, sets signed auth cookie
│   │       │   ├── logout/route.ts  # Clears auth cookie
│   │       │   └── ping/route.ts    # Authenticated keepalive used by IdleLock to refresh idle window
│   │       ├── groww/
│   │       │   └── sync/route.ts    # Read-only Groww sync (orders/positions/margin → paired trades)
│   │       └── watchlist/
│   │           └── route.ts         # Fetches previous-day NSE levels and upserts today's watchlist
│   └── lib/
│       ├── auth.ts                  # Password check, signed token create/verify, cookie helpers, request auth guard
│       ├── auth-constants.ts        # Auth cookie name + idle timeout (20 minutes)
│       ├── growwMath.ts             # Charges, P&L, sizing, breakeven, R, risk guard, IST market window
│       ├── growwMath.test.ts        # Unit tests for trading math/guardrails
│       ├── exportJournalPdf.ts      # Journal PDF export
│       └── supabase/
│           ├── client.ts            # Browser Supabase client
│           ├── server.ts            # Server Supabase client
│           └── admin.ts             # Service-role/admin Supabase client (server-only)
├── supabase/
│   ├── schema.sql                   # Tables, indexes, grants, sample seed trades
│   └── fix-rls.sql                  # Re-applies grants / disables RLS for the two cockpit tables
├── .env.example                     # Environment variable template
├── next.config.ts                   # Next.js config
├── package.json                     # Scripts and dependencies
└── tsconfig.json / eslint.config.mjs / postcss.config.mjs
```

## Local Setup

### Requirements

- Node.js compatible with the installed Next.js release
- npm
- A Supabase project
- Optional: Groww Trade API credentials (for broker sync)

### Run locally

1. Clone and enter the repo:

   ```bash
   git clone https://github.com/CodewithAli45/groww-cockpit.git
   cd groww-cockpit
   ```

2. Install dependencies (lockfile-respecting):

   ```bash
   npm ci
   ```

   Use `npm install` only if you intentionally want to refresh the lockfile.

3. Create local env file:

   ```bash
   cp .env.example .env.local
   ```

4. Fill in `.env.local` (see [Environment variables](#environment-variables)).

5. In Supabase SQL Editor, run [`supabase/schema.sql`](supabase/schema.sql).

6. Start the dev server:

   ```bash
   npm run dev
   ```

7. Open <http://localhost:3000> (or the port you run it on).

The dashboard loads plan/journal data from Supabase. Without valid Supabase values and schema, database-backed features will show setup/data errors.

## Environment Variables

Copy `.env.example` to `.env.local`. `.env.local` is ignored by Git.

| Variable | Required | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | Supabase project URL. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` / `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Yes | Supabase anon/publishable key used by browser client. |
| `SUPABASE_SERVICE_ROLE_KEY` | For sync endpoints | Server-only service-role key used by Groww/watchlist route handlers. (`SUPABASE_SECRET_KEY` / misspelled `SUPABASE_SECRETE_KEY` are also accepted.) Never expose as `NEXT_PUBLIC_*`. |
| `SITE_PASSWORD` | Recommended (required for gate) | Server-side password for the UI login gate. If unset, the proxy currently allows access to avoid accidental setup lockout. |
| `GROWW_API_KEY` | For generated Groww tokens | Groww Trade API key. |
| `GROWW_API_SECRET` | Optional | Used with API key for checksum/approval token flow. |
| `GROWW_TOTP_SECRET` | Optional | Base32 TOTP secret; sync route generates TOTP server-side. A base32 value in `GROWW_TOTP_TOKEN` is also accepted (a rotating 6-digit OTP is not reusable). |
| `GROWW_ACCESS_TOKEN` | Optional | Daily Groww access token. Takes precedence over generated tokens when present. |
| `NSE_MARKET_DATA_URL` | Optional | Yahoo-compatible chart URL template containing `{symbol}` (replaced with e.g. `SAIL.NS`). Leave blank for Yahoo Finance default. |

For Groww sync, configure either `GROWW_ACCESS_TOKEN`, or `GROWW_API_KEY` with the required secret/TOTP setup. Groww access tokens expire daily; manual trade logging still works when Groww sync is unavailable.

## Auth & Access Model

- **Primary gate:** `src/proxy.ts` (Next.js 16 proxy/middleware convention) runs before routes. Unauthenticated page requests redirect to `/login`; unauthenticated API requests return `401`.
- **Login:** `/login` posts to `/api/auth/login`, which validates `SITE_PASSWORD` with a timing-safe comparison and sets a signed `httpOnly` cookie (`gc_auth`, `SameSite=Lax`).
- **Session/idle lock:** the cookie contains a signed last-active timestamp (HMAC-SHA256). Proxy refreshes it on real page/API activity (sliding window). After 20 minutes of inactivity, the session is treated as expired; `IdleLock` also logs out client-side.
- **Defense in depth:** data API routes (`/api/watchlist`, `/api/groww/sync`) also verify the auth cookie server-side.
- **PWA note:** the service worker does **not** cache authenticated app pages (`/`) and uses network-only navigation so the proxy always decides access; it falls back to `offline.html` only when offline.
- **Single-user app:** there are no user accounts. This is a private personal tool, not a multi-user auth system.

### Important security note

The Supabase schema intentionally disables Row Level Security and grants anon/authenticated roles access to the two app tables (single-user, no-login DB model). The browser also uses the Supabase anon key directly. Keep the Supabase project and deployed app private. Do not use this setup for a public multi-user app or sensitive personal data without adding real authentication, RLS policies, and server-side authorization.

Never commit `.env.local` or expose service-role/Groww secrets in `NEXT_PUBLIC_*` variables.

## Supabase Database

The schema creates two application tables:

- `daily_plans` — one row per trade date (Nifty bias, JSON watchlist, discipline score, EOD lesson).
- `trades` — manual or Groww-synced completed round trips (prices, size, stop/target, execution notes, journal tags).

`supabase/schema.sql` also adds indexes (trade date / symbol+date), grants Data API roles access, and inserts two historical sandbox seed trades (TATASTEEL/SAIL). Re-running it does not duplicate those seed trades.

If manual inserts fail with `new row violates row-level security policy`, run [`supabase/fix-rls.sql`](supabase/fix-rls.sql) in the same Supabase project configured in `.env.local`.

## Groww Read-Only Sync

`POST /api/groww/sync`:

1. Uses `GROWW_ACCESS_TOKEN`, or requests a daily token via configured API key + TOTP/checksum method.
2. Reads current-day CASH orders, positions, and margin from Groww REST v1.
3. Filters completed intraday orders with filled quantity and average fill price.
4. Pairs opposite-side fills for the same symbol in time order into completed round trips.
5. Upserts paired trades using a stable combined Groww order identifier (prevents duplicate imports).

The sync is read-only with respect to Groww trading (no order create/modify/cancel endpoints). Partial/open positions without a matching closing leg are not inserted as completed journal trades. Imported round trips use estimated charges in notes; broker ledger values may differ.

## NSE Watchlist Refresh

`POST /api/watchlist` accepts an optional body:

```json
{
  "symbols": ["TATASTEEL", "NTPC", "BHEL"]
}
```

Without a symbol list, it fetches the default set (`TATASTEEL`, `NTPC`, `BHEL`, `POWERGRID`, `BPCL`, `GAIL`, `SAIL`, `COALINDIA`). It looks up the previous completed daily candle and merges PDH/PDL/PDC into today's saved watchlist while preserving plan, VWAP reference, and notes.

## Trading Math & Guardrails

[`src/lib/growwMath.ts`](src/lib/growwMath.ts) contains pure calculation logic for NSE intraday equity round trips:

- Brokerage per leg uses Groww's min/max formula.
- STT applies to the sell leg; stamp duty applies to the buy leg.
- NSE exchange turnover, SEBI, IPFT, and GST are included in estimated charges.
- Returns net P&L, margin estimate, breakeven movement/price, planned risk, and actual R together.
- Risk guard defaults: editable sandbox capital (`₹1,000` default), 1% per-trade risk cap, 2% daily loss cap.
- New entries are locked outside `09:30–11:15` and `14:30–15:10` IST, without a valid stop-loss, or after the daily loss cap is reached.

Values are planning estimates, not broker-confirmed margins or outcome guarantees. Always review final quantity/risk in Groww before placing a trade.

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start local dev server (Turbopack). |
| `npm run build` | Production build. |
| `npm start` | Serve production build. |
| `npm run lint` | Run ESLint. |
| `npm run typecheck` | TypeScript type check (`tsc --noEmit`). |
| `npm test` | Run Vitest unit tests (`growwMath` / guardrails). |

## Deploy (Vercel)

1. Import the GitHub repo into Vercel (Next.js defaults are fine).
2. Add env vars from `.env.example` for the target environments.
   - Required for dashboard: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` (or publishable key), `SITE_PASSWORD`.
   - Required for server sync routes: `SUPABASE_SERVICE_ROLE_KEY`.
   - Optional: Groww / NSE vars.
3. Do **not** prefix private keys with `NEXT_PUBLIC_`.
4. Redeploy after env changes.

Vercel serves over HTTPS (required for service workers/PWA install). After first visit, the production service worker installs and provides the offline fallback. Install from the browser install prompt (Chromium) or Safari Share → **Add to Home Screen** (iOS).

## Notes

- The app is designed for a single trader/private deployment.
- Service worker caches the app shell/static assets only; it never caches `/api` responses or Supabase/Groww data. Offline mode shows the fallback page; data/sync require network.
- `supabase/schema.sql` seeds sample historical sandbox trades for UI/demo validation.
