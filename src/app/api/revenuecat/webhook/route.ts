import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { mapRevenueCatEvent, transferUserIds, type RcEvent, type RcTransfer } from "@/lib/revenuecat";
import { applyAppleUpdate, syncFromRevenueCat } from "@/lib/apple-sync";

export const runtime = "nodejs";

function authorized(req: NextRequest): boolean {
  const secret = process.env.REVENUECAT_WEBHOOK_SECRET;
  if (!secret) return false;
  const given = Buffer.from(req.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** Keeps Apple subscriptions in sync. Set the same secret as the Authorization header in RevenueCat. */
export async function POST(req: NextRequest) {
  if (!authorized(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = (await req.json().catch(() => null)) as { event?: RcEvent & RcTransfer } | null;
  const event = body?.event;
  if (!event) return NextResponse.json({ ignored: true });

  try {
    // Restores can move a purchase between users: re-read both sides from RevenueCat.
    const moved = transferUserIds(event);
    if (moved.length) {
      for (const id of moved) await syncFromRevenueCat(id);
      return NextResponse.json({ ok: true });
    }
    const update = mapRevenueCatEvent(event);
    if (!update) return NextResponse.json({ ignored: true });
    await applyAppleUpdate(update);
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("RevenueCat webhook failed:", err);
    return NextResponse.json({ error: "Sync failed" }, { status: 500 }); // RevenueCat retries
  }
}
