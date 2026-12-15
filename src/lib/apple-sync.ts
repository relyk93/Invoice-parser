import { supabaseAdmin } from "./supabase-admin";
import { mapSubscriber, type RcSubscriberSubscription, type RcUpdate } from "./revenuecat";

/** Order-safe write (older events never overwrite newer ones; enforced inside the SQL function). */
export async function applyAppleUpdate(u: RcUpdate): Promise<"ok" | "user_deleted"> {
  const { error } = await supabaseAdmin().rpc("upsert_apple_subscription", {
    p_user: u.userId, p_status: u.status, p_plan: u.planId, p_product: u.productId,
    p_expires: u.expiresAt, p_cancel: u.cancelAtPeriodEnd, p_event_ms: u.eventMs,
  });
  if (error) {
    if (error.code === "23503") return "user_deleted";
    throw new Error(error.message);
  }
  return "ok";
}

/** Pull the user's current state straight from RevenueCat (used for restores and ownership transfers). */
export async function syncFromRevenueCat(userId: string): Promise<RcUpdate> {
  const key = process.env.REVENUECAT_SECRET_KEY;
  if (!key) throw new Error("REVENUECAT_SECRET_KEY is not set");
  // Stamp the snapshot with when we ASKED, so a slow response can't outrank a webhook that landed meanwhile.
  const askedAt = Date.now();
  const res = await fetch(`https://api.revenuecat.com/v1/subscribers/${encodeURIComponent(userId)}`, {
    headers: { authorization: `Bearer ${key}` },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`RevenueCat lookup failed: ${res.status}`);
  const body = (await res.json()) as { subscriber?: { subscriptions?: Record<string, RcSubscriberSubscription> } };
  const update = mapSubscriber(userId, body.subscriber?.subscriptions, askedAt);
  await applyAppleUpdate(update);
  return update;
}
