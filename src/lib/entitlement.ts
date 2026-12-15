import { supabaseAdmin } from "./supabase-admin";
import { effectiveAppleStatus, pickSubscription } from "./subscription";

export interface Entitlement {
  status: string | null;
  planId: string | null;
  source: "stripe" | "apple" | null;
}

/** The user's best subscription across Stripe (web) and Apple (iOS): an active one wins. */
export async function getEntitlement(userId: string): Promise<Entitlement> {
  const db = supabaseAdmin();
  const [stripe, apple] = await Promise.all([
    db.from("subscriptions").select("plan_id, status").eq("user_id", userId).maybeSingle(),
    db.from("apple_subscriptions").select("plan_id, status, current_period_end").eq("user_id", userId).maybeSingle(),
  ]);
  if (stripe.error || apple.error) throw new Error("Entitlement lookup failed");

  const appleEnt: Entitlement | null = apple.data
    ? { status: effectiveAppleStatus(apple.data.status, apple.data.current_period_end), planId: apple.data.plan_id, source: "apple" }
    : null;
  const stripeEnt: Entitlement | null = stripe.data
    ? { status: stripe.data.status, planId: stripe.data.plan_id, source: "stripe" }
    : null;
  return pickSubscription(appleEnt, stripeEnt) ?? { status: null, planId: null, source: null };
}
