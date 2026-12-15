import { NextRequest, NextResponse } from "next/server";
import Stripe from "stripe";
import { routeHandlerClient } from "@/lib/supabase-server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { PLANS } from "@/lib/plans";
import { accessState, isPlanId } from "@/lib/subscription";
import { isPrivateRelay } from "@/lib/email";

export const runtime = "nodejs";

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!);

function appUrl(req: NextRequest) {
  return process.env.NEXT_PUBLIC_APP_URL || req.nextUrl.origin;
}

export async function GET(req: NextRequest) {
  const planParam = req.nextUrl.searchParams.get("plan");
  if (!isPlanId(planParam)) {
    return NextResponse.json({ error: "Invalid plan" }, { status: 400 });
  }
  const plan = PLANS.find((p) => p.id === planParam);
  if (!plan || !plan.priceId) {
    return NextResponse.json({ error: "This plan isn't available right now." }, { status: 503 });
  }

  const supabase = routeHandlerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    // Keep the chosen plan through sign-in.
    return NextResponse.redirect(new URL(`/auth?plan=${plan.id}`, appUrl(req)));
  }

  const db = supabaseAdmin();
  const { data: sub, error: lookupError } = await db
    .from("subscriptions")
    .select("stripe_customer_id, status, plan_id")
    .eq("user_id", user.id)
    .maybeSingle();
  if (lookupError) {
    return NextResponse.json({ error: "We couldn't check your subscription. Please try again." }, { status: 503 });
  }

  // Subscribed through Apple: a second (Stripe) subscription would double-bill.
  const { data: apple, error: appleError } = await db.from("apple_subscriptions").select("status").eq("user_id", user.id).maybeSingle();
  if (appleError) return NextResponse.json({ error: "We couldn't check your subscription. Please try again." }, { status: 503 });
  if (apple && ["active", "past_due"].includes(accessState(apple.status))) {
    return NextResponse.redirect(new URL("/dashboard", appUrl(req)));
  }

  // Already subscribed: changing plans happens in the billing portal, not a second subscription.
  // (past-due users fix their card there too; a second subscription would double-bill).
  if (sub && ["active", "past_due"].includes(accessState(sub.status))) {
    return NextResponse.redirect(new URL("/api/stripe/portal", appUrl(req)));
  }

  let customerId = sub?.stripe_customer_id as string | undefined;
  if (!customerId) {
    const customer = await stripe.customers.create({
      // Apple "Hide My Email" relay addresses often can't receive receipts: let Checkout ask for a real one.
      email: isPrivateRelay(user.email) ? undefined : user.email,
      metadata: { userId: user.id } });
    customerId = customer.id;
    await db
      .from("subscriptions")
      .upsert({ user_id: user.id, stripe_customer_id: customerId, status: "inactive" }, { onConflict: "user_id" });
  }

  const session = await stripe.checkout.sessions.create({
    customer: customerId,
    mode: "subscription",
    line_items: [{ price: plan.priceId, quantity: 1 }],
    success_url: `${appUrl(req)}/dashboard?success=true`,
    cancel_url: `${appUrl(req)}/#pricing`,
    metadata: { userId: user.id, planId: plan.id },
    subscription_data: { metadata: { userId: user.id, planId: plan.id } },
  });

  return NextResponse.redirect(session.url!);
}
