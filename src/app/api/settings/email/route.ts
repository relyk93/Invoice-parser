import { NextRequest, NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { routeHandlerClient } from "@/lib/supabase-server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { isEmailConfigured, isPrivateRelay, isValidEmail, recipientFor, sendParsedEmail, sendVerificationEmail } from "@/lib/email";
import { normalizeInvoice } from "@/lib/invoice";
import { accessState } from "@/lib/subscription";
import { getEntitlement } from "@/lib/entitlement";

export const runtime = "nodejs";

async function getUser() {
  const { data: { user } } = await routeHandlerClient().auth.getUser();
  return user;
}

/** Atomically claim the shared 60s per-user slot for on-demand emails (confirmation + test). */
async function claimSlot(userId: string): Promise<boolean> {
  const { data, error } = await supabaseAdmin().rpc("claim_email_slot", { p_user: userId });
  return !error && data === true;
}

export async function GET() {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { data, error } = await supabaseAdmin()
    .from("user_settings").select("email_results, email_to, email_to_verified, email_pending").eq("user_id", user.id).maybeSingle();
  if (error) return NextResponse.json({ error: "Couldn't load email settings." }, { status: 503 });
  return NextResponse.json({
    available: isEmailConfigured(),
    enabled: !!data?.email_results,
    accountEmail: user.email ?? null,
    isRelay: isPrivateRelay(user.email),
    customAddress: data?.email_to_verified ? data.email_to : null,
    pendingAddress: data?.email_pending ?? null,
    customVerified: !!data?.email_to_verified,
    recipient: recipientFor(user.email, data),
  });
}

/** PUT { enabled: boolean } toggles emails. PUT { address: string | null } sets/clears a custom address (needs verification). */
export async function PUT(req: NextRequest) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const raw: unknown = await req.json().catch(() => null);
  const body = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as { enabled?: unknown; address?: unknown }) : null;
  const db = supabaseAdmin();

  if (body && "address" in body) {
    if (body.address === null) {
      const { error } = await db.from("user_settings").upsert(
        { user_id: user.id, email_to: null, email_to_verified: false, email_pending: null, email_verify_token: null, email_verify_expires: null },
        { onConflict: "user_id" });
      if (error) return NextResponse.json({ error: "Couldn't save. Please try again." }, { status: 500 });
      return NextResponse.json({ cleared: true });
    }
    if (typeof body.address !== "string" || !isValidEmail(body.address.trim())) {
      return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
    }
    if (!isEmailConfigured()) return NextResponse.json({ error: "Email isn't set up on this server yet." }, { status: 503 });
    if (!(await claimSlot(user.id))) return NextResponse.json({ error: "Please wait a minute before trying again." }, { status: 429 });

    // The current confirmed address keeps working until the new one is confirmed.
    const address = body.address.trim();
    const token = randomBytes(32).toString("hex");
    const { error } = await db.from("user_settings").upsert({
      user_id: user.id, email_pending: address, email_verify_token: token,
      email_verify_expires: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    }, { onConflict: "user_id" });
    if (error) return NextResponse.json({ error: "Couldn't save. Please try again." }, { status: 500 });

    const base = process.env.NEXT_PUBLIC_APP_URL || req.nextUrl.origin;
    const sent = await sendVerificationEmail(address, `${base}/api/settings/email/verify?token=${token}`);
    if (!sent) return NextResponse.json({ error: "We couldn't send the confirmation email. Check the address and try again." }, { status: 502 });
    return NextResponse.json({ pending: true });
  }

  if (!body || typeof body.enabled !== "boolean") {
    return NextResponse.json({ error: "Expected { enabled: boolean } or { address: string | null }" }, { status: 400 });
  }
  if (body.enabled && !isEmailConfigured()) {
    return NextResponse.json({ error: "Email isn't set up on this server yet." }, { status: 503 });
  }
  const { error } = await db.from("user_settings").upsert(
    { user_id: user.id, email_results: body.enabled, updated_at: new Date().toISOString() },
    { onConflict: "user_id" });
  if (error) return NextResponse.json({ error: "Couldn't save. Please try again." }, { status: 500 });
  return NextResponse.json({ enabled: body.enabled });
}

/** Send a sample email to the user's effective recipient. */
export async function POST() {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = supabaseAdmin();
  const sub = await getEntitlement(user.id).catch(() => null);
  if (!sub || accessState(sub.status) !== "active") {
    return NextResponse.json({ error: "An active subscription is required." }, { status: 402 });
  }
  const { data: s } = await db.from("user_settings").select("email_to, email_to_verified").eq("user_id", user.id).maybeSingle();
  const to = recipientFor(user.email, s);
  if (!to) return NextResponse.json({ error: "Add and confirm an email address first." }, { status: 400 });
  if (!(await claimSlot(user.id))) return NextResponse.json({ error: "Please wait a minute before sending another test." }, { status: 429 });

  const sample = normalizeInvoice({
    vendorName: "Sample Vendor", invoiceNumber: "INV-001", total: 120, currency: "USD",
    lineItems: [{ description: "Example item", quantity: 2, unitPrice: 60, total: 120 }],
  });
  const sent = await sendParsedEmail(to, "sample-invoice.pdf", sample);
  return NextResponse.json({ sent, to }, { status: sent ? 200 : 502 });
}
