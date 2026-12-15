import Anthropic from "@anthropic-ai/sdk";
import type { ParsedInvoice } from "@/types";
import { extractJson, normalizeInvoice } from "./invoice";

export type SupportedMediaType = "image/jpeg" | "image/png" | "image/webp" | "application/pdf";

const MODEL = process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5";

const SYSTEM_PROMPT = `You are an expert invoice and receipt data extractor.
Extract all available fields from the document and return a single valid JSON object.
If a field is not present, use null. Dates as YYYY-MM-DD when determinable. Numbers as plain numbers (no currency symbols or thousands separators). Currency as an ISO 4217 code.
Never add commentary outside the JSON.`;

const USER_PROMPT = `Extract the invoice/receipt data from this document and return ONLY a JSON object with this exact shape:
{
  "vendorName": string | null,
  "invoiceNumber": string | null,
  "invoiceDate": string | null,
  "dueDate": string | null,
  "lineItems": [{ "description": string, "quantity": number | null, "unitPrice": number | null, "total": number | null }],
  "subtotal": number | null,
  "tax": number | null,
  "total": number | null,
  "currency": string | null,
  "notes": string | null
}
Include every line item. "notes" may hold payment terms. If the document is not an invoice or receipt, return all fields null with an empty lineItems array.`;

let client: Anthropic | null = null;
function getClient() {
  client ??= new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  return client;
}

export class ExtractionError extends Error {}

export async function parseInvoiceFromBase64(
  base64: string,
  mediaType: SupportedMediaType
): Promise<ParsedInvoice> {
  // PDFs are "document" blocks; images MUST be "image" blocks.
  const fileBlock: Anthropic.ContentBlockParam =
    mediaType === "application/pdf"
      ? { type: "document", source: { type: "base64", media_type: "application/pdf", data: base64 } }
      : { type: "image", source: { type: "base64", media_type: mediaType, data: base64 } };

  const message = await getClient().messages.create({
    model: MODEL,
    max_tokens: 8192,
    system: [{ type: "text", text: SYSTEM_PROMPT, cache_control: { type: "ephemeral" } }],
    messages: [{ role: "user", content: [fileBlock, { type: "text", text: USER_PROMPT }] }],
  }, { timeout: 50_000, maxRetries: 1, signal: AbortSignal.timeout(55_000) });

  if (message.stop_reason === "max_tokens") {
    throw new ExtractionError("This document is too long to extract in one pass. Try a shorter document.");
  }

  const block = message.content.find((b) => b.type === "text");
  const text = block && block.type === "text" ? block.text : "";
  try {
    return normalizeInvoice(extractJson(text));
  } catch {
    throw new ExtractionError("We couldn't read structured data from this file. Try a clearer scan.");
  }
}
