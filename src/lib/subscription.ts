export type AccessState = "active" | "past_due" | "canceled" | "none";

/** Statuses that grant access to parsing. */
export const ACTIVE_STATUSES = ["active", "trialing"] as const;

export function accessState(status: string | null | undefined): AccessState {
  if (!status) return "none";
  if ((ACTIVE_STATUSES as readonly string[]).includes(status)) return "active";
  if (status === "past_due" || status === "unpaid") return "past_due";
  if (status === "canceled" || status === "incomplete_expired") return "canceled";
  return "none";
}

export function blockedReason(status: string | null | undefined): string {
  switch (accessState(status)) {
    case "past_due":
      return "Your last payment failed. Update your payment method in Manage billing to keep parsing.";
    case "canceled":
      return "Your subscription has ended. Choose a plan to keep parsing invoices.";
    default:
      return "An active subscription is required to parse invoices.";
  }
}

export function startOfMonthUTC(now = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

/** Only allow same-site relative paths (blocks open redirects like //evil.com). */
export function safeNext(next: string | null | undefined, fallback = "/dashboard"): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.includes("\\")) return fallback;
  return next;
}

export function isPlanId(v: string | null | undefined): v is "starter" | "pro" {
  return v === "starter" || v === "pro";
}

/**
 * Apple subscriptions carry an expiry; if a renewal/expiration webhook is ever missed, a stale
 * "active" row must not grant access forever. (Stripe rows are kept current by Stripe's own webhooks.)
 */
export function effectiveAppleStatus(status: string | null | undefined, periodEnd: string | null | undefined, now = Date.now()): string | null {
  if (!status) return null;
  if (accessState(status) === "active" && periodEnd && Date.parse(periodEnd) < now) return "canceled";
  return status;
}

/** Pick which subscription to honour: an active one wins (Apple first), else Apple, else Stripe. */
export function pickSubscription<T extends { status: string | null }>(apple: T | null, stripe: T | null): T | null {
  return [apple, stripe].find((c) => c && accessState(c.status) === "active") ?? apple ?? stripe ?? null;
}
