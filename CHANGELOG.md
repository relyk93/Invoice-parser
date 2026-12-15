# Changelog

All notable changes to Invoice Parser AI will be documented here.

Format follows [Keep a Changelog](https://keepachangelog.com/en/1.0.0/).

## [Unreleased]

### Added
- iOS app shell (Capacitor) with Apple In-App Purchase via RevenueCat; separate `apple_subscriptions` table; migration `006`
- Account deletion, privacy and terms pages, camera capture, installable web app manifest
- Excel (.xlsx) export, Google and Apple sign-in, signed webhook trigger (Zapier/Make/n8n) with SSRF protection, opt-in email of each parsed invoice via Gmail or iCloud SMTP; a verified "send results to" address (Apple Hide My Email users), migrations `003`, `004`, `005`
- Upload and parse directly from the dashboard; usage meter with per-plan quota
- Password reset; selected plan now survives sign-up, email confirmation and sign-in
- Copy-to-clipboard (TSV) for spreadsheets; Excel-safe CSV (UTF-8 BOM, formula-injection safe)
- History search and delete; server-side usage ledger so deleting history never resets quota
- Billing states: past due, canceled, scheduled cancellation, post-checkout activation polling
- Unit tests (`npm test`), ESLint config, migration `002`

### Fixed
- Production build failed on a type error
- JPG/PNG/WebP uploads were sent to Claude as the wrong content type
- Long invoices were truncated (token limit); malformed or partial model output crashed the UI
- Stripe webhook now syncs plan changes made in the billing portal, payment failures, and returns 5xx on DB errors so Stripe retries
- Quota can no longer be exceeded by concurrent uploads; failed parses don't consume quota
- Open redirect in the auth callback; 4 MB PDF cap to fit Vercel's request cap, with large phone photos auto-shrunk in the browser
- Upgraded Next.js to a patched 15.5.x release

### Removed
- Claim of Google OAuth support (not implemented)

### Planned
- Email delivery of parsed results
- QuickBooks / Xero export integration
- Bulk upload (multiple files at once)

## [0.1.0] - 2026-05-28

### Added
- Initial project setup
- Next.js 15 app with TypeScript and Tailwind CSS
- Claude AI invoice parsing (PDF + image support)
- Drag-and-drop upload zone
- Structured results table with CSV export
- Supabase auth (email + password)
- Stripe subscription billing (Starter + Pro plans)
- User dashboard with parse history
