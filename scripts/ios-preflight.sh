#!/usr/bin/env bash
# Checks everything the iOS release needs and says what's missing. Usage: scripts/ios-preflight.sh
cd "$(dirname "$0")/.."
[ -f .env.ios ] && { set -a; . ./.env.ios; set +a; }

fail=0
ok()  { printf "  \033[32m✓\033[0m %s\n" "$1"; }
bad() { printf "  \033[31m✗\033[0m %s\n      → %s\n" "$1" "$2"; fail=1; }

echo "iOS release pre-flight"
[ "$(uname)" = "Darwin" ] && ok "macOS" || bad "macOS" "iOS builds only run on a Mac"

if xcodebuild -version >/dev/null 2>&1; then ok "Xcode: $(xcodebuild -version | head -1)"
else bad "Xcode not installed" "Install Xcode from the Mac App Store, open it once, then: sudo xcode-select -s /Applications/Xcode.app"; fi

command -v fastlane >/dev/null && ok "fastlane" || bad "fastlane not installed" "brew install fastlane"
command -v node >/dev/null && ok "node $(node -v)" || bad "node missing" "Install Node 20+"

need() { # name, hint
  if [ -n "${!1}" ]; then ok "$1 is set"; else bad "$1 is not set" "$2"; fi
}
need APPLE_TEAM_ID  "developer.apple.com/account → Membership details → Team ID"
need ASC_KEY_ID     "App Store Connect → Users and Access → Integrations → Team Keys (role: App Manager)"
need ASC_ISSUER_ID  "Same page: the Issuer ID shown above the keys list"
if [ -n "$ASC_KEY_PATH" ] && [ -f "$(eval echo "$ASC_KEY_PATH")" ]; then ok "API key file found"
else bad "ASC_KEY_PATH missing or file not found" "Save the downloaded AuthKey_XXXX.p8 under ~/.appstoreconnect/private_keys/ (never in this repo) and set ASC_KEY_PATH"; fi
case "$CAP_SERVER_URL" in https://*) ok "CAP_SERVER_URL = $CAP_SERVER_URL" ;; *) bad "CAP_SERVER_URL must be your https production URL" "e.g. https://invoiceai.example.com (the app loads this site)";; esac

bundle="${CAP_APP_ID:-app.invoiceai.parser}"
grep -q "PRODUCT_BUNDLE_IDENTIFIER = $bundle;" ios/App/App.xcodeproj/project.pbxproj \
  && ok "Bundle ID $bundle matches the Xcode project" \
  || bad "Bundle ID $bundle isn't in the Xcode project" "Set CAP_APP_ID and re-run: npx cap add ios (or change it in Xcode), and use the same ID in App Store Connect"

[ -n "$NEXT_PUBLIC_SUPPORT_EMAIL" ] || echo "  • reminder: set NEXT_PUBLIC_SUPPORT_EMAIL in Vercel (Apple requires a support contact)"

echo
if [ $fail -eq 0 ]; then echo "All set. Run:  fastlane beta"; else echo "Fix the ✗ items above, then re-run."; exit 1; fi
