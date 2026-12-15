import type { LineItem, ParsedInvoice } from "../types";

function str(v: unknown): string | null {
  if (typeof v === "string") {
    const t = v.trim();
    return t === "" ? null : t;
  }
  if (typeof v === "number" && Number.isFinite(v)) return String(v);
  return null;
}

/**
 * Parse a number the model returned as text. Handles "1,234.50", "1.234,50", "12,50",
 * "(100.00)" (accounting negative) and currency symbols. Returns null when ambiguous
 * rather than guessing a wrong magnitude.
 */
export function parseAmount(raw: string): number | null {
  let t = raw.trim();
  let negative = false;
  if (/^\(.*\)$/.test(t)) { negative = true; t = t.slice(1, -1); }
  t = t.replace(/[^0-9.,\-]/g, "");
  if (/^-/.test(t) || /-$/.test(t)) { negative = true; }
  t = t.replace(/-/g, "");
  if (!/\d/.test(t)) return null;

  const lastDot = t.lastIndexOf(".");
  const lastComma = t.lastIndexOf(",");
  let normalized: string;
  if (lastDot !== -1 && lastComma !== -1) {
    const decimalSep = lastDot > lastComma ? "." : ",";
    const thousandsSep = decimalSep === "." ? "," : ".";
    normalized = t.split(thousandsSep).join("").replace(decimalSep, ".");
  } else if (lastComma !== -1) {
    if (/^\d{1,3}(,\d{3})+$/.test(t)) normalized = t.replace(/,/g, "");
    else if (/^\d+,\d{1,2}$/.test(t)) normalized = t.replace(",", ".");
    else return null;
  } else if (lastDot !== -1) {
    if (/^\d+\.\d+$/.test(t)) normalized = t;
    else if (/^\d{1,3}(\.\d{3})+$/.test(t)) normalized = t.replace(/\./g, "");
    else return null;
  } else {
    normalized = t;
  }
  const n = Number(normalized);
  if (!Number.isFinite(n)) return null;
  return negative ? -n : n;
}

function num(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string") return parseAmount(v);
  return null;
}

/** Coerce untrusted model output into a ParsedInvoice the UI can always render. */
export function normalizeInvoice(raw: unknown): ParsedInvoice {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const items = Array.isArray(r.lineItems) ? r.lineItems : [];
  const lineItems: LineItem[] = items
    .filter((i): i is Record<string, unknown> => !!i && typeof i === "object")
    .map((i) => ({
      description: str(i.description) ?? "",
      quantity: num(i.quantity),
      unitPrice: num(i.unitPrice),
      total: num(i.total),
    }));
  const currency = str(r.currency);
  return {
    vendorName: str(r.vendorName),
    invoiceNumber: str(r.invoiceNumber),
    invoiceDate: str(r.invoiceDate),
    dueDate: str(r.dueDate),
    lineItems,
    subtotal: num(r.subtotal),
    tax: num(r.tax),
    total: num(r.total),
    currency: currency ? currency.toUpperCase() : null,
    notes: str(r.notes),
  };
}

/** Pull the first balanced-looking JSON object out of model text (handles ```json fences). */
export function extractJson(text: string): unknown {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end <= start) throw new Error("No JSON found in model response");
  return JSON.parse(text.slice(start, end + 1));
}

/** Neutralise spreadsheet formula injection (=, +, -, @, tab, CR) in text cells. */
export function safeCell(value: string): string {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}

function csvEscape(v: string): string {
  return `"${v.replace(/"/g, '""')}"`;
}

function n(v: number | null): string {
  return v == null ? "" : String(v);
}

function rows(data: ParsedInvoice): string[][] {
  return [
    ["Vendor", "Invoice #", "Invoice Date", "Due Date", "Currency", "Subtotal", "Tax", "Total", "Notes"],
    [
      safeCell(data.vendorName ?? ""), safeCell(data.invoiceNumber ?? ""),
      safeCell(data.invoiceDate ?? ""), safeCell(data.dueDate ?? ""), safeCell(data.currency ?? ""),
      n(data.subtotal), n(data.tax), n(data.total), safeCell(data.notes ?? ""),
    ],
    [],
    ["Description", "Quantity", "Unit Price", "Line Total"],
    ...data.lineItems.map((li) => [safeCell(li.description), n(li.quantity), n(li.unitPrice), n(li.total)]),
  ];
}

/** CSV with UTF-8 BOM so Excel reads non-ASCII correctly. */
export function toCsv(data: ParsedInvoice): string {
  return "﻿" + rows(data).map((r) => r.map(csvEscape).join(",")).join("\r\n");
}

/** Tab-separated, for pasting straight into Excel / Google Sheets. */
export function toTsv(data: ParsedInvoice): string {
  return rows(data)
    .map((r) => r.map((c) => c.replace(/[\t\r\n]+/g, " ")).join("\t"))
    .join("\n");
}

export function exportFileName(data: ParsedInvoice): string {
  const base = [data.vendorName, data.invoiceNumber].filter(Boolean).join("-") || "invoice";
  return base.replace(/[^a-z0-9]+/gi, "-").replace(/^-+|-+$/g, "").toLowerCase().slice(0, 60) + ".csv";
}

const SYMBOLS: Record<string, string> = { USD: "$", EUR: "€", GBP: "£", CAD: "CA$", AUD: "A$", JPY: "¥", INR: "₹" };

export function formatMoney(value: number | null | undefined, currency: string | null | undefined): string {
  if (value == null) return "—";
  const code = currency?.toUpperCase();
  const symbol = code ? (SYMBOLS[code] ?? `${code} `) : "$";
  return `${value < 0 ? "-" : ""}${symbol}${Math.abs(value).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
