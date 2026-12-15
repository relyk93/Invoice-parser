import type { CapacitorConfig } from "@capacitor/cli";

// The app has server routes (auth, parsing, billing), so the native shell loads the deployed site.
// Set CAP_SERVER_URL to your production URL (https) before `npx cap sync ios`.
const serverUrl = process.env.CAP_SERVER_URL;

const config: CapacitorConfig = {
  // Must match the Bundle ID you register in the Apple Developer portal.
  appId: process.env.CAP_APP_ID || "app.invoiceai.parser",
  appName: "InvoiceAI",
  webDir: "public",
  ...(serverUrl ? { server: { url: serverUrl, cleartext: false } } : {}),
  ios: { contentInset: "automatic", limitsNavigationsToAppBoundDomains: false },
};

export default config;
