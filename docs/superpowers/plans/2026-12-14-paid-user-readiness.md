# Paid-user readiness: review + improvement plan

**Goal:** Someone who pays $12–$29/mo and opens the app should be able to sign up, subscribe, parse an invoice, export it, find it later, and manage billing, with no dead ends.

**Approach (my call, user asked for simple + quick):** fix what's broken first, add the few features paying users expect, keep the existing UI style and stack, add tests only for pure logic. Skip big new surface area (Google OAuth, Excel/QuickBooks export, bulk upload, legal pages).

**Verified starting state:** `tsc` fails (so `next build` fails), ESLint was unconfigured, no tests.

## Tasks

### 1. Make it build and keep it honest
- Fix TS error in `api/parse/route.ts`; ESLint flat config (done); `npm test` via `node --test` + `tsx`.

### 2. Extraction that works for every accepted file type
- Images are currently sent as `document` blocks (invalid for JPG/PNG/WebP): use `image` blocks for images, `document` for PDF.
- Raise `max_tokens` (2048 truncates long invoices), detect `stop_reason === "max_tokens"`, model id from `ANTHROPIC_MODEL` env.
- `normalizeInvoice()`: coerce Claude's JSON into a safe `ParsedInvoice` (lineItems always an array, numbers parsed, strings trimmed). Prevents UI crash on missing fields.
- Route: Vercel-safe size limit (4 MB, serverless body cap is 4.5 MB), `maxDuration`, check the DB insert error, return the saved id, JSON errors always.

### 3. Plan choice survives auth; subscribing works end-to-end
- Pricing buttons go straight to `/api/stripe/checkout?plan=…`; unauthenticated users are sent to `/auth?plan=…`; signed-in users aren't bounced to the dashboard.
- Auth: after sign-in/sign-up/confirm, continue to checkout via full-page navigation (cross-origin `fetch` to Stripe was broken); email-confirm callback carries `plan`; sanitize `next` (open redirect); add "Forgot password" + reset flow.
- Don't create a second subscription for someone already active (send to the billing portal).

### 4. Subscription state stays correct
- Webhook: sync `plan_id` + `price_id` on `customer.subscription.updated` (portal upgrade/downgrade), handle `invoice.payment_failed`, treat `trialing` as active, reuse one `syncSubscription()`; return 500 on DB failure so Stripe retries.
- `canParse` allows `active`/`trialing`; distinct messages for past_due / canceled / no plan.
- One server-side usage helper used by dashboard and quota (no more "count of last 50 rows").

### 5. Dashboard is the home for paying users
- Upload + result right on the dashboard; usage meter; billing state banners (past due, canceled, quota hit) with the right action; success banner polls briefly until the webhook lands.
- History: search by file/vendor/invoice #, delete (migration `002` adds delete policy), loading/error states.

### 6. Export people actually use
- CSV: UTF-8 BOM, formula-injection-safe, real line-item table, filename from vendor/invoice #. "Copy for spreadsheet" (TSV) button.

### 7. Hygiene
- Honest README/CHANGELOG/ROADMAP (no Google OAuth claim), `.env.example` (`ANTHROPIC_MODEL`), dynamic footer year, a11y labels/roles on upload zone, errors, buttons.

## Verification
`npm run lint && npx tsc --noEmit && npm test && npm run build`, then `codex review --uncommitted`, fix confirmed findings, re-run, commit on a feature branch, push.
