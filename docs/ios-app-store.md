# iOS App Store setup

The iOS app is a Capacitor shell that loads the deployed website, with Apple In-App Purchase
(through RevenueCat) for subscriptions. On the web, Stripe is unchanged. Access = an active
subscription in *either* `subscriptions` (Stripe) or `apple_subscriptions` (Apple).

## One-time accounts (needs you)
1. Apple Developer Program ($99/yr), then install **Xcode** from the Mac App Store.
2. App Store Connect: create the app with a Bundle ID (default `app.invoiceai.parser`; change `CAP_APP_ID` if needed).
3. Create two auto-renewable subscriptions in one subscription group: Starter ($12/mo) and Pro ($29/mo).
4. RevenueCat (free tier): add the app, import the products, create an Offering with two packages
   whose **custom identifiers are exactly `starter` and `pro`**. Copy the iOS public SDK key.
5. RevenueCat webhook: URL `https://<your-site>/api/revenuecat/webhook`, Authorization header
   `Bearer <REVENUECAT_WEBHOOK_SECRET>`.
6. Set the env vars from `.env.example` (iOS section) in Vercel, and run migration `006`.

## Build
```bash
export CAP_SERVER_URL=https://<your-production-site>
npm run ios:sync
npm run ios:open        # opens Xcode: set Team + signing, run on a device, then Archive -> App Store Connect
```

## One-command release (after the one-time setup)
```bash
cp .env.ios.example .env.ios      # fill in once: Team ID, API key id/issuer/path, production URL
brew install fastlane
./scripts/ios-preflight.sh        # tells you exactly what's missing
fastlane beta                     # syncs, builds, signs (automatic, via the API key) and uploads to TestFlight
```
The build then shows up in App Store Connect → TestFlight after Apple processes it (about 10–30 min).
Submitting for App Review (screenshots, privacy answers, "Submit") stays a manual step in App Store Connect.
The App Store Connect API key (`.p8`) must live outside the repo (e.g. `~/.appstoreconnect/private_keys/`).
`ITSAppUsesNonExemptEncryption` is set to false (the app only uses standard HTTPS), so TestFlight won't ask each build.

## Review checklist (Apple rules this app is built around)
- IAP only inside the app (no Stripe links/mentions on iOS); Restore Purchases button present.
- Prices shown come from the App Store, not hard-coded.
- Sign in with Apple offered alongside email (Google is hidden in the iOS app: Google blocks OAuth in webviews).
- In-app account deletion; privacy policy + terms URLs (`/privacy`, `/terms`) and a support email.
- App Review tests with sandbox purchases against production: sandbox events are accepted by design.
- Give reviewers a demo account in the review notes.
- A thin website wrapper can be rejected (guideline 4.2): the camera button is the native-feeling feature;
  consider a share-sheet extension and push notifications before submitting.

## Known gaps
- The fastlane lane and the iOS project have never been run: Xcode wasn't installed when they were written. Expect small fixes on the first real run.
- Apple subscriptions can't be cancelled by us: account deletion warns the user to cancel in iOS Settings.
