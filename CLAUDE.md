# Invoice Parser AI

Next.js 15 + React 19 + Supabase (auth/DB) + Stripe (subscriptions) + Anthropic Claude (extraction).
Users upload a PDF/image invoice, get structured data (vendor, dates, line items, totals), export it.
Plans: Starter $12/mo (50 docs/mo), Pro $29/mo (unlimited).

## Commands
- Dev: `npm run dev`
- Lint: `npm run lint`
- Typecheck: `npx tsc --noEmit`
- Build: `npm run build`
- Tests: `npm test` (node:test via tsx, covers pure logic in `src/lib`)

## Product requirements (what a paying user expects)
- Sign up / sign in / password reset; subscribing never loses the chosen plan.
- Upload (PDF, JPG, PNG, WebP) from the dashboard and see the extracted result immediately.
- Accurate extraction incl. line items, tax, totals, currency; clear errors, never a blank crash.
- Export: CSV (Excel-safe) and copy-to-clipboard for spreadsheets.
- History: every parse saved, searchable, re-openable, deletable.
- Billing visibility: plan, usage this month, renewal date, manage/cancel in Stripe portal,
  clear messaging for past-due / canceled / over-quota.
- Subscription state stays correct through Stripe webhooks (upgrade, downgrade, cancel, payment failure).

## Codex review-and-fix workflow (enabled for this project)
Act as orchestrator; Codex is the independent reviewer/fixer.
After each meaningful feature:
1. Finish edits and run lint, typecheck, tests, build.
2. Before committing: `PATH=/Users/kyler_king/.local/node/bin:$PATH codex review --uncommitted`
3. Evaluate findings; address confirmed problems.
4. Delegate fixes with: `codex exec --sandbox workspace-write "<specific instructions>"`
5. Wait for Codex to finish before editing files again.
6. Re-run lint, typecheck, tests, build. Review final diff, report remaining issues.
Codex sessions don't inherit chat history: pass the requirements above with every task.
Look for bugs, security flaws, broken user flows, accessibility issues, missing error handling, regressions.
Work on a feature branch, not directly on `main`.
