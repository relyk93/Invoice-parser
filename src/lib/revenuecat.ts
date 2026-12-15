import type { PlanId } from "../types";

export interface RcEvent {
  type?: string;
  app_user_id?: string;
  product_id?: string;
  expiration_at_ms?: number | null;
  event_timestamp_ms?: number;
  store?: string;
}

/** TRANSFER events move a purchase between RevenueCat users (e.g. on restore): they list ids instead of app_user_id. */
export interface RcTransfer { type?: string; transferred_from?: string[]; transferred_to?: string[] }

export function transferUserIds(e: RcTransfer): string[] {
  if (e.type !== "TRANSFER") return [];
  return [...(e.transferred_from ?? []), ...(e.transferred_to ?? [])].filter((id) => UUID.test(id)).map((id) => id.toLowerCase());
}

export interface RcSubscriberSubscription {
  expires_date?: string | null;
  store?: string;
  unsubscribe_detected_at?: string | null;
  billing_issues_detected_at?: string | null;
}

/** Derive the current Apple subscription state from RevenueCat's REST subscriber record. */
export function mapSubscriber(
  userId: string,
  subs: Record<string, RcSubscriberSubscription> | undefined,
  now = Date.now()
): RcUpdate {
  const apple = Object.entries(subs ?? {})
    .filter(([, v]) => v.store === "app_store")
    .map(([productId, v]) => ({ productId, v, exp: v.expires_date ? Date.parse(v.expires_date) : null }))
    .sort((a, b) => (b.exp ?? Infinity) - (a.exp ?? Infinity));
  const best = apple[0];
  const live = !!best && (best.exp === null || best.exp > now);
  return {
    userId: userId.toLowerCase(),
    status: !live ? "canceled" : best.v.billing_issues_detected_at ? "past_due" : "active",
    planId: best ? planFromProduct(best.productId) : null,
    expiresAt: best?.exp ? new Date(best.exp).toISOString() : null,
    cancelAtPeriodEnd: live && !!best.v.unsubscribe_detected_at,
    productId: best?.productId ?? null,
    eventMs: now,
  };
}

export interface RcUpdate {
  userId: string;
  status: "active" | "past_due" | "canceled";
  planId: PlanId | null;
  expiresAt: string | null;
  cancelAtPeriodEnd: boolean;
  productId: string | null;
  eventMs: number;
}

// NOTE: sandbox (TestFlight / App Review) purchases are accepted on purpose: Apple's reviewers test
// purchases in the sandbox against the production build. Only invited testers can make them.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Map an App Store product id to our plan. Prefer exact env ids; fall back to the name. */
export function planFromProduct(productId: string | null | undefined): PlanId | null {
  if (!productId) return null;
  if (productId === process.env.REVENUECAT_PRODUCT_PRO) return "pro";
  if (productId === process.env.REVENUECAT_PRODUCT_STARTER) return "starter";
  // Fallback: match "pro"/"starter" only as a whole word segment (e.g. app.pro.monthly), never inside "production".
  if (/(^|[._\-])pro([._\-]|$)/i.test(productId)) return "pro";
  if (/(^|[._\-])starter([._\-]|$)/i.test(productId)) return "starter";
  return null;
}

/**
 * Translate a RevenueCat webhook event into a subscription update, or null to ignore it.
 * app_user_id is the Supabase user id (set when the app configures purchases).
 */
export function mapRevenueCatEvent(e: RcEvent, now = Date.now()): RcUpdate | null {
  if (!e.type || !e.app_user_id || !UUID.test(e.app_user_id)) return null; // TEST events / anonymous users
  if (e.store && e.store !== "APP_STORE") return null;

  const expiresMs = e.expiration_at_ms ?? null;
  const base = {
    userId: e.app_user_id.toLowerCase(),
    planId: planFromProduct(e.product_id),
    expiresAt: expiresMs ? new Date(expiresMs).toISOString() : null,
    productId: e.product_id ?? null,
    eventMs: e.event_timestamp_ms ?? now,
  };
  const live = expiresMs === null || expiresMs > now;

  switch (e.type) {
    case "INITIAL_PURCHASE":
    case "RENEWAL":
    case "PRODUCT_CHANGE":
    case "UNCANCELLATION":
      return { ...base, status: live ? "active" : "canceled", cancelAtPeriodEnd: false };
    case "CANCELLATION": // auto-renew turned off (or refunded): access lasts until expiration
      return { ...base, status: live ? "active" : "canceled", cancelAtPeriodEnd: true };
    case "BILLING_ISSUE":
      return { ...base, status: live ? "past_due" : "canceled", cancelAtPeriodEnd: false };
    case "EXPIRATION":
      return { ...base, status: "canceled", cancelAtPeriodEnd: false };
    default:
      return null;
  }
}
