import { NextResponse } from "next/server";
import { routeHandlerClient } from "@/lib/supabase-server";
import { syncFromRevenueCat } from "@/lib/apple-sync";

export const runtime = "nodejs";

/** After a purchase or restore, the app asks the server to re-read the user's entitlement from RevenueCat. */
export async function POST() {
  const { data: { user } } = await routeHandlerClient().auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const u = await syncFromRevenueCat(user.id);
    return NextResponse.json({ active: u.status === "active" || u.status === "past_due", status: u.status });
  } catch (err) {
    console.error("RevenueCat sync failed:", err);
    return NextResponse.json({ error: "Couldn't confirm your purchase yet. It will appear shortly." }, { status: 502 });
  }
}
