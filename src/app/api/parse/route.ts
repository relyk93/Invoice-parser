import { NextRequest, NextResponse, after } from "next/server";
import { ExtractionError, parseInvoiceFromBase64, type SupportedMediaType } from "@/lib/anthropic";
import { routeHandlerClient } from "@/lib/supabase-server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { releaseReservation, reserveParse } from "@/lib/usage";
import { deliverWebhook } from "@/lib/webhook";
import { recipientFor, sendParsedEmail } from "@/lib/email";

export const runtime = "nodejs";
export const maxDuration = 60;

// Vercel serverless request bodies are capped at 4.5 MB, so stay safely under it.
const MAX_BYTES = 4 * 1024 * 1024;

function detectType(bytes: Uint8Array): SupportedMediaType | null {
  const ascii = (s: number, e: number) => String.fromCharCode(...bytes.slice(s, e));
  if (ascii(0, 5) === "%PDF-") return "application/pdf";
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes[0] === 0x89 && ascii(1, 4) === "PNG") return "image/png";
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "image/webp";
  return null;
}

export async function POST(req: NextRequest) {
  const supabase = routeHandlerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Please sign in to parse invoices." }, { status: 401 });
  }

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return NextResponse.json({ error: "Invalid upload. Please try again." }, { status: 400 });
  }

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "No file provided." }, { status: 400 });
  }
  if (file.size === 0) {
    return NextResponse.json({ error: "That file is empty." }, { status: 400 });
  }
  if (file.size > MAX_BYTES) {
    return NextResponse.json({ error: "File exceeds the 4 MB limit." }, { status: 413 });
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  // Trust the file's actual bytes, not the browser-reported MIME type.
  const mediaType = detectType(bytes);
  if (!mediaType) {
    return NextResponse.json(
      { error: "Unsupported or corrupted file. Use PDF, JPG, PNG, or WebP." },
      { status: 415 }
    );
  }

  const reservation = await reserveParse(user.id);
  if (!reservation.allowed) {
    return NextResponse.json({ error: reservation.reason }, { status: reservation.status });
  }

  let result;
  try {
    result = await parseInvoiceFromBase64(Buffer.from(bytes).toString("base64"), mediaType);
  } catch (err) {
    console.error("Parse error:", err);
    await releaseReservation(reservation.reservationId); // failed parses don't cost quota
    const message =
      err instanceof ExtractionError ? err.message : "We couldn't process that file. Please try again.";
    return NextResponse.json({ error: message }, { status: err instanceof ExtractionError ? 422 : 502 });
  }

  const { data: saved, error: saveError } = await supabaseAdmin()
    .from("parse_results")
    .insert({ user_id: user.id, file_name: file.name.slice(0, 255), data: result })
    .select("id, parsed_at")
    .single();

  if (saveError) {
    // Still hand the user their data; they just won't see it in history.
    console.error("Failed to save parse result:", saveError);
    return NextResponse.json({ result, saved: false });
  }

  // Fire the user's webhook (Zapier etc.) after the response is sent.
  after(async () => {
    const { data: settings } = await supabaseAdmin()
      .from("user_settings").select("webhook_url, webhook_secret, email_results, email_to, email_to_verified").eq("user_id", user.id).maybeSingle();
    // Independent deliveries: a slow SMTP server must not delay the webhook (or vice versa).
    await Promise.allSettled([
      settings?.email_results && recipientFor(user.email, settings)
        ? sendParsedEmail(recipientFor(user.email, settings)!, file.name, result)
        : null,
      settings?.webhook_url && settings.webhook_secret
        ? deliverWebhook(settings.webhook_url, settings.webhook_secret, "invoice.parsed", {
            id: saved.id, fileName: file.name, parsedAt: saved.parsed_at, invoice: result,
          })
        : null,
    ]);
  });

  return NextResponse.json({ result, saved: true, id: saved.id, fileName: file.name, parsedAt: saved.parsed_at });
}
