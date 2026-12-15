import { NextRequest, NextResponse } from "next/server";
import Stripe from "stripe";
import { routeHandlerClient } from "@/lib/supabase-server";
import { supabaseAdmin } from "@/lib/supabase-admin";

export const runtime = "nodejs";

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!);

/** Permanently delete the signed-in user's account: stops billing, then removes all their data. */
export async function POST(req: NextRequest) {
  const supabase = routeHandlerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = (await req.json().catch(() => null)) as { confirm?: unknown } | null;
  if (body?.confirm !== "DELETE") {
    return NextResponse.json({ error: 'Type DELETE to confirm.' }, { status: 400 });
  }

  const db = supabaseAdmin();
  const { data: sub, error: subError } = await db
    .from("subscriptions").select("stripe_customer_id").eq("user_id", user.id).maybeSingle();
  if (subError) return NextResponse.json({ error: "Couldn't check your subscription. Please try again." }, { status: 503 });

  // Stop billing first, using Stripe as the source of truth (our row may not have the
  // subscription id yet if the checkout webhook is still in flight). If this fails we abort,
  // so nobody keeps paying for a deleted account.
  try {
    const customerId = sub?.stripe_customer_id;
    if (customerId) {
      const open = await stripe.checkout.sessions.list({ customer: customerId, status: "open", limit: 100 });
      for (const session of open.data) await stripe.checkout.sessions.expire(session.id);

      const subs = await stripe.subscriptions.list({ customer: customerId, status: "all", limit: 100 });
      for (const s of subs.data) {
        if (s.status !== "canceled" && s.status !== "incomplete_expired") await stripe.subscriptions.cancel(s.id);
      }
    }
  } catch (err) {
    console.error("Account deletion: Stripe cancel failed:", err);
    return NextResponse.json({ error: "We couldn't cancel your subscription. Nothing was deleted; please try again." }, { status: 502 });
  }

  // Cascades to parse_results, usage_events, subscriptions and user_settings.
  const { error } = await db.auth.admin.deleteUser(user.id);
  if (error) {
    console.error("Account deletion failed:", error);
    return NextResponse.json({ error: "We couldn't delete your account. Please try again or contact support." }, { status: 500 });
  }

  await supabase.auth.signOut().catch(() => null);
  return NextResponse.json({ deleted: true });
}
