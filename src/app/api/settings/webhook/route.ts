import { NextRequest, NextResponse } from "next/server";
import { routeHandlerClient } from "@/lib/supabase-server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { assertSafeWebhookUrl, deliverWebhook, newWebhookSecret } from "@/lib/webhook";

export const runtime = "nodejs";

async function getUser() {
  const { data: { user } } = await routeHandlerClient().auth.getUser();
  return user;
}

export async function GET() {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { data } = await supabaseAdmin().from("user_settings").select("webhook_url, webhook_secret").eq("user_id", user.id).maybeSingle();
  return NextResponse.json({ url: data?.webhook_url ?? null, secret: data?.webhook_secret ?? null });
}

/** PUT { url: string | null } saves (or clears) the webhook. POST { test: true } sends a test event. */
export async function PUT(req: NextRequest) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = (await req.json().catch(() => null)) as { url?: unknown } | null;
  if (!body || !("url" in body) || (body.url !== null && typeof body.url !== "string")) {
    return NextResponse.json({ error: "Expected { url: string | null }" }, { status: 400 });
  }
  const url = body.url;
  const db = supabaseAdmin();

  if (url === null) {
    const { error } = await db.from("user_settings").upsert({ user_id: user.id, webhook_url: null, webhook_secret: null, updated_at: new Date().toISOString() });
    if (error) return NextResponse.json({ error: "Couldn't remove the webhook. Please try again." }, { status: 500 });
    return NextResponse.json({ url: null, secret: null });
  }
  try {
    await assertSafeWebhookUrl(url);
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Invalid URL" }, { status: 400 });
  }
  const { data: existing } = await db.from("user_settings").select("webhook_secret").eq("user_id", user.id).maybeSingle();
  const secret = existing?.webhook_secret ?? newWebhookSecret();
  const { error } = await db.from("user_settings").upsert({ user_id: user.id, webhook_url: url, webhook_secret: secret, updated_at: new Date().toISOString() });
  if (error) return NextResponse.json({ error: "Couldn't save. Please try again." }, { status: 500 });
  return NextResponse.json({ url, secret });
}

export async function POST() {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { data } = await supabaseAdmin().from("user_settings").select("webhook_url, webhook_secret").eq("user_id", user.id).maybeSingle();
  if (!data?.webhook_url || !data.webhook_secret) return NextResponse.json({ error: "Save a webhook URL first." }, { status: 400 });
  const ok = await deliverWebhook(data.webhook_url, data.webhook_secret, "invoice.test", { message: "Hello from InvoiceAI" });
  return NextResponse.json({ delivered: ok });
}
