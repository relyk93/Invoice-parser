import { NextRequest, NextResponse } from "next/server";
import Stripe from "stripe";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { accessState } from "@/lib/subscription";
import { PLANS } from "@/lib/plans";

export const runtime = "nodejs";

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!);

function planFromPrice(priceId: string | undefined) {
  return PLANS.find((p) => p.priceId && p.priceId === priceId)?.id ?? null;
}

/** Newer Stripe API versions moved current_period_end onto the subscription item. */
function periodEnd(sub: Stripe.Subscription): string | null {
  const legacy = (sub as unknown as { current_period_end?: number }).current_period_end;
  const seconds = legacy ?? (sub.items.data[0] as unknown as { current_period_end?: number } | undefined)?.current_period_end;
  return seconds ? new Date(seconds * 1000).toISOString() : null;
}

/** Make our subscriptions row mirror a Stripe subscription (single source of truth). */
async function syncSubscription(sub: Stripe.Subscription, fallbackPlanId?: string | null, userId?: string | null) {
  const db = supabaseAdmin();
  const item = sub.items.data[0];
  const customerId = typeof sub.customer === "string" ? sub.customer : sub.customer.id;
  const row = {
    stripe_customer_id: customerId,
    stripe_subscription_id: sub.id,
    plan_id: planFromPrice(item?.price.id) ?? fallbackPlanId ?? null,
    price_id: item?.price.id ?? null,
    status: sub.status,
    current_period_end: periodEnd(sub),
    cancel_at_period_end: sub.cancel_at_period_end,
  };

  let resolvedUserId = userId ?? (sub.metadata?.userId as string | undefined);
  if (!resolvedUserId) {
    const { data: byCustomer, error: lookupError } = await db
      .from("subscriptions").select("user_id").eq("stripe_customer_id", customerId).maybeSingle();
    if (lookupError) throw new Error(lookupError.message); // transient failure: let Stripe retry
    resolvedUserId = byCustomer?.user_id as string | undefined;
  }
  if (!resolvedUserId) {
    // A canceled subscription for a deleted account has nobody to update: acknowledge it so Stripe stops retrying.
    if (sub.status === "canceled") {
      console.log(`Ignoring canceled subscription ${sub.id}: no matching user (account deleted?)`);
      return;
    }
    throw new Error(`No user found for Stripe customer ${customerId}`);
  }

  const { data: existing, error: lookupError } = await db
    .from("subscriptions")
    .select("stripe_subscription_id, status")
    .eq("user_id", resolvedUserId)
    .maybeSingle();
  if (lookupError) throw new Error(lookupError.message);
  if (existing?.stripe_subscription_id && existing.stripe_subscription_id !== sub.id &&
      accessState(existing.status) === "active" && accessState(sub.status) !== "active") {
    console.log("Ignoring stale Stripe subscription event:", sub.id);
    return;
  }

  const { error } = await db
    .from("subscriptions")
    .upsert({ user_id: resolvedUserId, ...row }, { onConflict: "user_id" });
  if (error) {
    // 23503 = foreign key violation: the user (from metadata) was deleted. Nothing to update.
    if (error.code === "23503") {
      console.log(`Ignoring event for subscription ${sub.id}: user no longer exists`);
      return;
    }
    throw new Error(error.message);
  }
}

export async function POST(req: NextRequest) {
  const body = await req.text();
  const sig = req.headers.get("stripe-signature");
  if (!sig) {
    return NextResponse.json({ error: "Missing stripe-signature header" }, { status: 400 });
  }

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(body, sig, process.env.STRIPE_WEBHOOK_SECRET!);
  } catch (err) {
    console.error("Webhook signature verification failed:", err);
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  try {
    switch (event.type) {
      case "checkout.session.completed": {
        const session = event.data.object as Stripe.Checkout.Session;
        if (session.mode === "subscription" && session.subscription) {
          const sub = await stripe.subscriptions.retrieve(session.subscription as string);
          await syncSubscription(sub, session.metadata?.planId, session.metadata?.userId);
        }
        break;
      }
      case "customer.subscription.created":
      case "customer.subscription.updated":
      case "customer.subscription.deleted": {
        // Events can arrive out of order: always sync Stripe's CURRENT state, not the event snapshot.
        const eventSub = event.data.object as Stripe.Subscription;
        await syncSubscription(await stripe.subscriptions.retrieve(eventSub.id));
        break;
      }
      case "invoice.payment_failed":
      case "invoice.paid": {
        const invoice = event.data.object as Stripe.Invoice;
        if (invoice.subscription) {
          const sub = await stripe.subscriptions.retrieve(invoice.subscription as string);
          await syncSubscription(sub);
        }
        break;
      }
    }
  } catch (err) {
    // 500 makes Stripe retry, so a transient DB error never leaves a paying user locked out.
    console.error(`Webhook ${event.type} failed:`, err);
    return NextResponse.json({ error: "Webhook handler failed" }, { status: 500 });
  }

  return NextResponse.json({ received: true });
}
