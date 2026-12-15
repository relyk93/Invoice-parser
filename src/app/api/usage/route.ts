import { NextResponse } from "next/server";
import { routeHandlerClient } from "@/lib/supabase-server";
import { getMonthlyUsage } from "@/lib/usage";

export const runtime = "nodejs";

export async function GET() {
  const { data: { user } } = await routeHandlerClient().auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    return NextResponse.json({ usage: await getMonthlyUsage(user.id) });
  } catch {
    return NextResponse.json({ error: "Couldn't load usage" }, { status: 503 });
  }
}
