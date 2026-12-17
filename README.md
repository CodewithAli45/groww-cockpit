# Groww Cockpit

A mobile-first intraday trading cockpit with a cool, light-blue palette and automated journal for a single NSE equity trader. It combines a date-based trading plan, previous-day levels, position sizing, a manual trade journal, and read-only Groww account sync. The production app can be installed as a PWA and provides an offline shell fallback.

Orders are always placed manually in the Groww mobile app. This project does not submit, modify, or cancel broker orders.

## Features

- **Daily dashboard:** balance, today's net P&L, win rate, expectancy, live IST clock, allowed trading window, and daily loss lockout.
- **Pre-trade guardrail:** position size based on stop distance and a 1% balance risk cap, 5× margin estimate, estimated round-trip charges, breakeven price, and a go/no-go status.
- **Date-based plan:** Nifty bias, editable NSE watchlist levels and plans, discipline score, and end-of-day lesson. Edits autosave to Supabase.
- **Trade journal:** manual entry or editing of imported trades, including setup, mistake tag, rule-followed status, MAE/MFE, notes, P&L, charges, and R multiple.
- **Groww sync:** reads today's orders, positions, and available margin. Completed intraday buy/sell legs are paired and saved to the journal.
- **NSE levels:** fetches previous completed daily candles from Yahoo Finance for the default NSE watchlist and saves PDH, PDL, and PDC.
- **Installable PWA:** web manifest, generated app icons, production service worker, online/offline indicator, and an offline fallback screen.
- **Historical sample trades:** the SQL setup seeds the TATASTEEL and SAIL sandbox trades dated 2026-11-12 and 2026-12-15.

## Technology

- Next.js App Router and React
- TypeScript
- Tailwind CSS and Lucide icons
- Supabase Postgres with `@supabase/supabase-js` and `@supabase/ssr`
- Groww Trade API REST v1, called only from server-side route handlers
- Yahoo Finance chart endpoint for previous-day NSE levels

## Requirements

- Node.js compatible with the installed Next.js release
- npm
- A Supabase project
- Optional: Groww Trade API access and credentials for broker sync

## Local setup

1. Clone the repository and enter its directory:

   ```bash
   git clone https://github.com/CodewithAli45/groww-cockpit.git
   cd groww-cockpit
   ```

2. Install the exact dependency versions from the lockfile:

   ```bash
   npm ci
   ```

   Use `npm install` if you intentionally want npm to refresh the lockfile.

3. Create your local environment file:

   ```bash
   cp .env.example .env.local
   ```

4. Fill in the Supabase values described below. Open the Supabase SQL Editor and run [`supabase/schema.sql`](supabase/schema.sql).

5. Start the development server:

   ```bash
   npm run dev
   ```

6. Open <http://localhost:3000>.

The dashboard loads its plan and journal from Supabase. Without valid Supabase values and the schema, the page displays a setup error and database-backed features remain unavailable.

For installation, deploy over HTTPS and open the site in a supported browser. Chromium browsers show an **Install app** action when the browser allows installation; on iPhone/iPad, use Safari's Share menu and choose **Add to Home Screen**. The service worker caches the app shell and same-origin static assets only. It never caches `/api` responses or Supabase/Groww data. Offline use shows the fallback page; journal data, edits, and sync require a network connection.

## Deploy to Vercel

Import this GitHub repository into Vercel and keep the detected Next.js framework and default build settings. Add the variables from `.env.example` in the Vercel project settings for each environment where you plan to run the app. `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` are needed for the dashboard; set `SUPABASE_SERVICE_ROLE_KEY` for the server-side Groww and NSE sync routes. Groww credentials are optional. Do not add a `NEXT_PUBLIC_` prefix to private keys. Redeploy after changing environment variables.

Vercel serves the app over HTTPS, which is required for service workers and PWA installation. After the first visit, the production service worker installs and enables the app-shell fallback. The app can be installed from a supported browser's install prompt or the Safari Share menu on iOS.

## Environment variables

Copy `.env.example` to `.env.local`. `.env.local` is ignored by Git.

| Variable | Required | Description |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | Supabase project URL. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` or `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Yes | Supabase anon/publishable key used by the browser client. |
| `SUPABASE_SERVICE_ROLE_KEY` | For sync endpoints | Server-only service-role key used by Groww and watchlist route handlers. `SUPABASE_SECRET_KEY` and the existing misspelled `SUPABASE_SECRETE_KEY` are also accepted. Never expose any of these in a `NEXT_PUBLIC_*` variable. |
| `GROWW_API_KEY` | For generated tokens | Groww Trade API key. |
| `GROWW_API_SECRET` | Optional | Used with the API key to request a token through Groww's checksum/approval flow. |
| `GROWW_TOTP_SECRET` | Optional | Base32 TOTP secret. When configured with the API key, the sync route generates a TOTP code server-side. A base32 value in `GROWW_TOTP_TOKEN` is also accepted; a rotating six-digit OTP is not a reusable secret. |
| `GROWW_ACCESS_TOKEN` | Optional | Daily access token. When present, it takes precedence over generated tokens. |
| `NSE_MARKET_DATA_URL` | Optional | Yahoo-compatible chart URL template. Include `{symbol}`; it is replaced with an NSE Yahoo symbol such as `SAIL.NS`. Leave blank to use Yahoo Finance's default chart URL. |

For Groww sync, configure either a usable `GROWW_ACCESS_TOKEN`, or `GROWW_API_KEY` with the required secret/TOTP configuration. Access tokens expire daily. If Groww credentials are missing or expired, manual trade logging remains available.

## Supabase database

The schema creates only two application tables:

- `daily_plans`: one row per trade date, containing Nifty bias, JSON watchlist, discipline score, and EOD lesson.
- `trades`: manual or Groww-synced completed round trips, including prices, size, stop/target, execution notes, and journal tags.

The migration adds indexes for trade date and symbol/date, grants the Data API roles access to both tables, and inserts the two historical sandbox trades. Re-running the SQL does not duplicate those seed trades. If you ran an earlier copy of the schema before the grants were added, run the updated `supabase/schema.sql` again.

If manual inserts fail with `new row violates row-level security policy`, run [`supabase/fix-rls.sql`](supabase/fix-rls.sql) in the SQL Editor for the same Supabase project configured in `.env.local`. It disables RLS on the two cockpit tables and reapplies the required Data API grants.

### Important access model

This is intentionally a single-user, no-login project. Row Level Security is disabled by the schema as requested. The browser uses the Supabase anon key directly, which means data access is not protected by user-level policies. Keep the Supabase project and deployed app private. Do not use this configuration for a publicly accessible app or store sensitive personal data in it. Before public deployment, add authentication, RLS policies, and authorization checks for the API routes.

The service-role key is used only in server code. Never commit `.env.local`, paste service credentials into client components, or publish a service-role key.

## Groww read-only sync

`POST /api/groww/sync` performs these steps:

1. Uses `GROWW_ACCESS_TOKEN`, or requests a daily token with the configured API key and TOTP/checksum method.
2. Reads the current day's CASH order list, positions, and margin from Groww REST v1.
3. Filters completed intraday orders with filled quantity and average fill price.
4. Pairs opposite-side fills for the same symbol in time order to form completed round trips.
5. Upserts paired trades using a stable combined Groww order identifier, preventing duplicate imports on repeat syncs.

The sync is read-only with respect to Groww trading. It does not call order create, modify, cancel, or smart-order endpoints. Partial/open positions without a matching closing leg are not inserted as completed journal trades. Imported round trips use estimated charges in the note; broker ledger values may differ due to rounding and actual execution details.

## NSE watchlist refresh

`POST /api/watchlist` accepts an optional JSON body such as:

```json
{
  "symbols": ["TATASTEEL", "NTPC", "BHEL"]
}
```

Without a symbol list, it fetches `TATASTEEL`, `NTPC`, `BHEL`, `POWERGRID`, `BPCL`, `GAIL`, `SAIL`, and `COALINDIA`. It looks up the previous completed daily candle, then merges PDH, PDL, and PDC into today's saved watchlist while preserving the plan, VWAP reference, and notes. Ref VWAP and if-then plans can be edited in the dashboard.

## Trading math and guardrails

[`src/lib/growwMath.ts`](src/lib/growwMath.ts) contains pure TypeScript calculations for NSE intraday equity round trips:

- Brokerage per leg uses Groww's minimum/maximum formula.
- STT applies to the sell leg; stamp duty applies to the buy leg.
- NSE exchange turnover, SEBI, IPFT, and GST are included in the estimated charges.
- Net P&L, margin estimate, breakeven movement/price, planned risk, and actual R are returned together.
- The risk guard defaults to editable sandbox capital of ₹1,000, a 1% per-trade risk cap, and a 2% daily loss cap.
- New entries are locked outside 09:30–11:15 and 14:30–15:10 IST, without a valid stop-loss, or after the daily loss cap is reached.

These values are planning estimates, not broker-confirmed margins or a guarantee of outcomes. Position sizing does not place or reserve an order. Review the final quantity and risk in Groww before placing a trade.

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Run the local development server. |
| `npm run build` | Build for production. |
| `npm start` | Serve the production build. |
| `npm run lint` | Run ESLint. |
| `npm run typecheck` | Run the TypeScript compiler without emitting files. |
| `npm test` | Run the Groww math and guardrail unit tests with Vitest. |

## Project layout

```text
src/
  app/
    api/groww/sync/route.ts   # Read-only Groww sync
    api/watchlist/route.ts    # Previous-day market levels
    globals.css              # Light-blue palette and Tailwind CSS
    manifest.ts              # PWA web manifest
    pwa-controls.tsx          # Install control and network status
    icon.tsx                 # Generated app icon
    apple-icon.tsx           # Generated Apple touch icon
    page.tsx                 # Single-screen dashboard and journal
  lib/
    growwMath.ts             # Charges, P&L, sizing, guardrails
    growwMath.test.ts        # Unit tests for the math functions
    supabase/                # Browser, SSR, and service-role helpers
supabase/
  schema.sql                 # Tables, indexes, and sandbox seed trades
public/
  sw.js                      # App-shell service worker (production)
  offline.html               # Network-unavailable fallback
```
