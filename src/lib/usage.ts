import { supabaseAdmin } from "./supabase-admin";
import { PLANS } from "./plans";
import { accessState, blockedReason, startOfMonthUTC } from "./subscription";

/** Documents used this month, from the server-controlled ledger (not mutable history). */
export async function getMonthlyUsage(userId: string): Promise<number> {
  const { count, error } = await supabaseAdmin()
    .from("usage_events")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .gte("created_at", startOfMonthUTC().toISOString());
  if (error || count == null) throw new Error(`Usage lookup failed: ${error?.message ?? "no count"}`);
  return count;
}

export type Reservation =
  | { allowed: true; reservationId: string }
  | { allowed: false; reason: string; status: number };

/** Reserve quota before calling Claude. Release the reservation if parsing fails. */
export async function reserveParse(userId: string): Promise<Reservation> {
  const db = supabaseAdmin();

  const { data: sub, error: subError } = await db
    .from("subscriptions")
    .select("plan_id, status")
    .eq("user_id", userId)
    .maybeSingle();
  if (subError) return { allowed: false, reason: "We couldn't verify your plan. Please try again.", status: 503 };

  if (!sub || accessState(sub.status) !== "active") {
    return { allowed: false, reason: blockedReason(sub?.status), status: 402 };
  }

  const plan = PLANS.find((p) => p.id === sub.plan_id);
  if (!plan) return { allowed: false, reason: "Unknown plan. Please contact support.", status: 402 };

  const { data: reservationId, error } = await db.rpc("reserve_usage", {
    p_user: userId,
    p_limit: plan.documentsPerMonth === "unlimited" ? null : plan.documentsPerMonth,
  });
  if (error) return { allowed: false, reason: "We couldn't verify your usage. Please try again.", status: 503 };
  if (reservationId === null) {
    return {
      allowed: false,
      reason: `You've used all ${plan.documentsPerMonth} documents this month. Upgrade to Pro for unlimited.`,
      status: 402,
    };
  }

  return { allowed: true, reservationId };
}

export async function releaseReservation(id: string): Promise<void> {
  const { error } = await supabaseAdmin().from("usage_events").delete().eq("id", id);
  if (error) console.error("Failed to release usage reservation:", error);
}
