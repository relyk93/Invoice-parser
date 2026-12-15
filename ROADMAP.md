# Roadmap

## v0.1 — MVP ✅
- [x] Project scaffold (Next.js + Supabase + Stripe)
- [x] Drag-and-drop upload (PDF + image)
- [x] Claude AI extraction
- [x] Results table + CSV export + copy for spreadsheet
- [x] Supabase auth (email + password reset)
- [x] Stripe billing (Starter $12/mo, Pro $29/mo)
- [x] Usage limits enforcement per plan
- [ ] Deploy to Vercel

## v0.2 — Retention & Growth
- [x] Parse history with search, paging and delete
- [x] Google and Apple sign-in (enable each provider in Supabase)
- [x] Email results to inbox after parsing (Gmail or iCloud SMTP)
- [ ] One-click re-parse (needs original-file storage)

## v0.3 — Integrations
- [x] Excel (.xlsx) export
- [x] Zapier / webhook trigger on parse complete
- [ ] Google Sheets direct push
- [ ] QuickBooks Online export

## v0.4 — Power Users
- [ ] Bulk upload (zip of invoices)
- [ ] Custom extraction fields
- [ ] Team accounts / seat billing

## App Store readiness
- [x] In-app account deletion (cancels billing, removes all data)
- [x] Privacy policy and terms pages
- [x] "Take a photo" camera capture, installable web app manifest
- [x] iOS billing: Apple In-App Purchase via RevenueCat, Stripe stays on web
- [x] Native iOS shell scaffolded (Capacitor) — see docs/ios-app-store.md
- [ ] Build, sign and test on a real device (needs Xcode + Apple Developer account)
- [ ] Share-sheet extension / push notifications (to avoid a 'thin wrapper' rejection)
- [ ] App Store listing, screenshots, privacy labels

## Not planned
- Public REST API (not what these users need)
- Referral program

## Future
- Mobile app (React Native)
- White-label / embedded widget for accountants
- Enterprise SSO + audit logs
