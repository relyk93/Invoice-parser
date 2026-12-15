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
