import { Capacitor } from "@capacitor/core";
import type { PlanId } from "@/types";

export function isNativeIOS(): boolean {
  return typeof window !== "undefined" && Capacitor.getPlatform() === "ios";
}

let configuredFor: string | null = null;

async function purchases(userId: string) {
  const apiKey = process.env.NEXT_PUBLIC_REVENUECAT_IOS_KEY;
  if (!apiKey) throw new Error("Purchases aren't set up yet.");
  const { Purchases } = await import("@revenuecat/purchases-capacitor");
  if (configuredFor !== userId) {
    // appUserID = Supabase user id, so the server knows whose subscription changed.
    await Purchases.configure({ apiKey, appUserID: userId });
    configuredFor = userId;
  }
  return Purchases;
}

/** Ask our server to re-read the entitlement from RevenueCat. "error" means we couldn't verify (not "no purchase"). */
async function confirmOnServer(): Promise<"active" | "inactive" | "error"> {
  try {
    const res = await fetch("/api/revenuecat/sync", { method: "POST" });
    if (!res.ok) return "error";
    return (await res.json()).active ? "active" : "inactive";
  } catch {
    return "error";
  }
}

/** Localized App Store prices (Apple requires showing the storefront price, not a hard-coded one). */
export async function getPlanPrices(userId: string): Promise<Partial<Record<PlanId, string>>> {
  const Purchases = await purchases(userId);
  const offerings = await Purchases.getOfferings();
  const out: Partial<Record<PlanId, string>> = {};
  // In RevenueCat, give each package the custom identifier "starter" or "pro".
  for (const p of offerings.current?.availablePackages ?? []) {
    if (p.identifier === "starter" || p.identifier === "pro") out[p.identifier] = `${p.product.priceString}/mo`;
  }
  return out;
}

/** Start the Apple purchase sheet. Resolves false if the user cancelled. */
export async function purchasePlan(userId: string, planId: PlanId): Promise<boolean> {
  const Purchases = await purchases(userId);
  const offerings = await Purchases.getOfferings();
  const pkg = offerings.current?.availablePackages.find((p) => p.identifier === planId);
  if (!pkg) throw new Error("That plan isn't available right now. Please try again later.");
  try {
    await Purchases.purchasePackage({ aPackage: pkg });
  } catch (err) {
    if ((err as { userCancelled?: boolean }).userCancelled) return false;
    throw err;
  }
  await confirmOnServer(); // best effort: the webhook will also deliver it
  return true;
}

/** Restore purchases made with this Apple ID. Throws if we couldn't verify; otherwise whether one was found. */
export async function restorePurchases(userId: string): Promise<boolean> {
  const Purchases = await purchases(userId);
  await Purchases.restorePurchases();
  const result = await confirmOnServer();
  if (result === "error") throw new Error("We couldn't verify your purchases right now. Please try again in a moment.");
  return result === "active";
}
