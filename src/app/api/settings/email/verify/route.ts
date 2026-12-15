import { NextRequest, NextResponse } from "next/server";
import { routeHandlerClient } from "@/lib/supabase-server";
import { supabaseAdmin } from "@/lib/supabase-admin";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const base = process.env.NEXT_PUBLIC_APP_URL || req.nextUrl.origin;
  const token = req.nextUrl.searchParams.get("token") ?? "";
  const { data: { user } } = await routeHandlerClient().auth.getUser();
  // Must be signed in as the account that asked; sign in, then come straight back here.
  if (!user) {
    const back = `/api/settings/email/verify?token=${encodeURIComponent(token)}`;
    return NextResponse.redirect(new URL(`/auth?next=${encodeURIComponent(back)}`, base));
  }
  if (token.length < 32) return NextResponse.redirect(new URL("/dashboard?email=invalid", base));

  const db = supabaseAdmin();
  const { data: row } = await db.from("user_settings").select("email_pending").eq("user_id", user.id).eq("email_verify_token", token).gt("email_verify_expires", new Date().toISOString()).maybeSingle();
  if (!row?.email_pending) return NextResponse.redirect(new URL("/dashboard?email=invalid", base));

  // Atomic: the token and expiry are re-checked in the UPDATE itself, so a replaced/expired request can't promote an address.
  const { data: updated, error } = await db.from("user_settings")
    .update({ email_to: row.email_pending, email_to_verified: true, email_pending: null, email_verify_token: null, email_verify_expires: null })
    .eq("user_id", user.id).eq("email_verify_token", token).eq("email_pending", row.email_pending)
    .gt("email_verify_expires", new Date().toISOString())
    .select("user_id");
  if (error) return NextResponse.redirect(new URL("/dashboard?email=error", base));
  return NextResponse.redirect(new URL(updated?.length ? "/dashboard?email=verified" : "/dashboard?email=invalid", base));
}
