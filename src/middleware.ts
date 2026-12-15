import { createMiddlewareClient } from "@supabase/auth-helpers-nextjs";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

export async function middleware(req: NextRequest) {
  const res = NextResponse.next();
  const supabase = createMiddlewareClient({ req, res });

  // Refresh session so cookies stay valid
  const { data: { session } } = await supabase.auth.getSession();

  const { pathname, searchParams } = req.nextUrl;

  if (pathname.startsWith("/dashboard") && !session) {
    return NextResponse.redirect(new URL("/auth", req.url));
  }

  // Signed-in users skip the sign-in form, except when finishing a password reset
  // or arriving from a pricing button (the form forwards them to checkout).
  if (pathname === "/auth" && session && !searchParams.has("reset")) {
    const plan = searchParams.get("plan");
    const target = plan === "starter" || plan === "pro" ? `/api/stripe/checkout?plan=${plan}` : "/dashboard";
    return NextResponse.redirect(new URL(target, req.url));
  }

  return res;
}

export const config = {
  matcher: ["/dashboard/:path*", "/auth"],
};
