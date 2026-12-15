import { createRouteHandlerClient } from "@supabase/auth-helpers-nextjs";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { isPlanId, safeNext } from "@/lib/subscription";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const code = searchParams.get("code");
  const plan = searchParams.get("plan");
  let next = safeNext(searchParams.get("next"));

  const planParam = isPlanId(plan) ? `&plan=${plan}` : "";

  if (code) {
    const supabase = createRouteHandlerClient({ cookies });
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) {
      return NextResponse.redirect(new URL(`/auth?error=link_expired${planParam}`, req.url));
    }
  }

  // Email-confirmation links resume the plan the user picked before signing up.
  if (isPlanId(plan)) next = `/api/stripe/checkout?plan=${plan}`;

  return NextResponse.redirect(new URL(next, req.url));
}
