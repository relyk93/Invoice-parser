import { NextRequest, NextResponse } from "next/server";
import { routeHandlerClient } from "@/lib/supabase-server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { isEmailConfigured, sendParsedEmail } from "@/lib/email";
import { normalizeInvoice } from "@/lib/invoice";
import { accessState } from "@/lib/subscription";

export const runtime = "nodejs";

async function getUser() {
  const { data: { user } } = await routeHandlerClient().auth.getUser();
  return user;
}

export async function GET() {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { data, error } = await supabaseAdmin().from("user_settings").select("email_results").eq("user_id", user.id).maybeSingle();
  if (error) return NextResponse.json({ error: "Couldn't load email settings." }, { status: 503 });
  return NextResponse.json({ available: isEmailConfigured(), enabled: !!data?.email_results, address: user.email ?? null });
}

export async function PUT(req: NextRequest) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = (await req.json().catch(() => null)) as { enabled?: unknown } | null;
  if (!body || typeof body.enabled !== "boolean") {
    return NextResponse.json({ error: "Expected { enabled: boolean }" }, { status: 400 });
  }
  if (body.enabled && !isEmailConfigured()) {
    return NextResponse.json({ error: "Email isn't set up on this server yet." }, { status: 503 });
  }
  const { error } = await supabaseAdmin().from("user_settings").upsert(
    { user_id: user.id, email_results: body.enabled, updated_at: new Date().toISOString() },
    { onConflict: "user_id" }
  );
  if (error) return NextResponse.json({ error: "Couldn't save. Please try again." }, { status: 500 });
  return NextResponse.json({ enabled: body.enabled });
}

/** Send a sample email to the signed-in user's own address. */
export async function POST() {
  const user = await getUser();
  if (!user?.email) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = supabaseAdmin();
  const { data: sub } = await db.from("subscriptions").select("status").eq("user_id", user.id).maybeSingle();
  if (accessState(sub?.status) !== "active") {
    return NextResponse.json({ error: "An active subscription is required." }, { status: 402 });
  }
  // 60s cooldown per user, stored in the DB so it holds across serverless instances.
  const { data: s } = await db.from("user_settings").select("last_test_email_at").eq("user_id", user.id).maybeSingle();
  if (s?.last_test_email_at && Date.now() - new Date(s.last_test_email_at).getTime() < 60_000) {
    return NextResponse.json({ error: "Please wait a minute before sending another test." }, { status: 429 });
  }
  await db.from("user_settings").upsert({ user_id: user.id, last_test_email_at: new Date().toISOString() }, { onConflict: "user_id" });

  const sample = normalizeInvoice({
    vendorName: "Sample Vendor", invoiceNumber: "INV-001", total: 120, currency: "USD",
    lineItems: [{ description: "Example item", quantity: 2, unitPrice: 60, total: 120 }],
  });
  const sent = await sendParsedEmail(user.email, "sample-invoice.pdf", sample);
  return NextResponse.json({ sent }, { status: sent ? 200 : 502 });
}
