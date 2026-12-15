import test from "node:test";
import assert from "node:assert/strict";
import { parseAmount, normalizeInvoice, extractJson, safeCell, toCsv, toTsv, exportFileName, formatMoney } from "../src/lib/invoice";
import { accessState, safeNext, startOfMonthUTC, isPlanId } from "../src/lib/subscription";

test("normalizeInvoice survives garbage", () => {
  const out = normalizeInvoice(null);
  assert.deepEqual(out.lineItems, []);
  assert.equal(out.total, null);
  assert.equal(normalizeInvoice({ lineItems: "nope" }).lineItems.length, 0);
});

test("normalizeInvoice coerces numbers and strings", () => {
  const out = normalizeInvoice({
    vendorName: "  Acme  ", total: "$1,234.50", currency: "usd", tax: NaN,
    lineItems: [{ description: "Widget", quantity: "2", unitPrice: "10.00", total: 20 }, null, 5],
  });
  assert.equal(out.vendorName, "Acme");
  assert.equal(out.total, 1234.5);
  assert.equal(out.currency, "USD");
  assert.equal(out.tax, null);
  assert.equal(out.lineItems.length, 1);
  assert.equal(out.lineItems[0].quantity, 2);
});

test("extractJson handles fences and rejects prose", () => {
  assert.deepEqual(extractJson('```json\n{"a":1}\n```'), { a: 1 });
  assert.throws(() => extractJson("sorry, no"));
});

test("safeCell blocks formula injection", () => {
  for (const s of ["=1+1", "+cmd", "-2", "@SUM(A1)"]) assert.equal(safeCell(s), `'${s}`);
  assert.equal(safeCell("Acme"), "Acme");
});

test("exports neutralise formulas in dates and currency but preserve negative numbers", () => {
  const data = normalizeInvoice({ invoiceDate: "=1+1", dueDate: "+2", currency: "=3", total: -4 });
  assert.ok(toCsv(data).includes(`"'=1+1","'+2","'=3"`));
  assert.deepEqual(toTsv(data).split("\n")[1].split("\t").slice(2, 8), ["'=1+1", "'+2", "'=3", "", "", "-4"]);
});

test("csv has BOM, escapes quotes, neutralises formulas", () => {
  const data = normalizeInvoice({ vendorName: '=HYPERLINK("x")', lineItems: [{ description: 'He said "hi"', total: 5 }] });
  const csv = toCsv(data);
  assert.ok(csv.startsWith("﻿"));
  assert.ok(csv.includes(`"'=HYPERLINK(""x"")"`));
  assert.ok(csv.includes('"He said ""hi"""'));
});

test("tsv strips tabs/newlines inside cells", () => {
  const tsv = toTsv(normalizeInvoice({ notes: "a\tb\nc", lineItems: [] }));
  assert.ok(!/a\tb/.test(tsv));
});

test("exportFileName is filesystem safe", () => {
  assert.equal(exportFileName(normalizeInvoice({ vendorName: "Acme & Co.", invoiceNumber: "INV/001" })), "acme-co-inv-001.csv");
  assert.equal(exportFileName(normalizeInvoice({})), "invoice.csv");
});

test("formatMoney", () => {
  assert.equal(formatMoney(1234.5, "usd"), "$1,234.50");
  assert.equal(formatMoney(null, "USD"), "—");
  assert.equal(formatMoney(5, "CHF"), "CHF 5.00");
});

test("accessState maps Stripe statuses", () => {
  assert.equal(accessState("active"), "active");
  assert.equal(accessState("trialing"), "active");
  assert.equal(accessState("past_due"), "past_due");
  assert.equal(accessState("canceled"), "canceled");
  assert.equal(accessState("inactive"), "none");
  assert.equal(accessState(null), "none");
});

test("safeNext blocks open redirects", () => {
  assert.equal(safeNext("/dashboard?x=1"), "/dashboard?x=1");
  assert.equal(safeNext("//evil.com"), "/dashboard");
  assert.equal(safeNext("https://evil.com"), "/dashboard");
  assert.equal(safeNext("/\\evil.com"), "/dashboard");
  assert.equal(safeNext(null), "/dashboard");
});

test("startOfMonthUTC and isPlanId", () => {
  assert.equal(startOfMonthUTC(new Date("2026-12-14T10:00:00Z")).toISOString(), "2026-12-01T00:00:00.000Z");
  assert.ok(isPlanId("pro"));
  assert.ok(!isPlanId("enterprise"));
});

test("parseAmount handles locales and refuses to guess", () => {
  assert.equal(parseAmount("$1,234.50"), 1234.5);
  assert.equal(parseAmount("€1.234,56"), 1234.56);
  assert.equal(parseAmount("12,50"), 12.5);
  assert.equal(parseAmount("1,234"), 1234);
  assert.equal(parseAmount("(100.00)"), -100);
  assert.equal(parseAmount("-5.25"), -5.25);
  assert.equal(parseAmount("1,23,45"), null);
  assert.equal(parseAmount("n/a"), null);
});

import { isPrivateAddress, signPayload } from "../src/lib/webhook";

test("isPrivateAddress blocks internal ranges", () => {
  for (const ip of ["127.0.0.1", "10.0.0.5", "192.168.1.1", "172.16.0.1", "169.254.169.254", "100.64.0.1", "::1", "fd00::1", "::ffff:10.0.0.1", "::ffff:a00:1", "::ffff:7f00:1", "::ffff:c0a8:101", "0.0.0.0"]) {
    assert.ok(isPrivateAddress(ip), ip);
  }
  for (const ip of ["8.8.8.8", "::ffff:808:808", "172.32.0.1", "2606:4700:4700::1111"]) assert.ok(!isPrivateAddress(ip), ip);
});

test("signPayload is deterministic and secret-dependent", () => {
  assert.equal(signPayload("a", "1", "{}"), signPayload("a", "1", "{}"));
  assert.notEqual(signPayload("a", "1", "{}"), signPayload("b", "1", "{}"));
});

import { buildEmailHtml, escapeHtml } from "../src/lib/email";

test("email html escapes untrusted document text", () => {
  const html = buildEmailHtml('<img src=x onerror=1>.pdf', normalizeInvoice({ vendorName: "<script>alert(1)</script>", lineItems: [{ description: '"><b>x</b>' }] }));
  assert.ok(!html.includes("<script>"));
  assert.ok(!html.includes("<img"));
  assert.ok(!html.includes("<b>x</b>"));
  assert.equal(escapeHtml(`&<>"'`), "&amp;&lt;&gt;&quot;&#39;");
});

import { isPrivateRelay, isValidEmail, recipientFor } from "../src/lib/email";

test("apple relay detection and recipient selection", () => {
  assert.ok(isPrivateRelay("abc123@privaterelay.appleid.com"));
  assert.ok(!isPrivateRelay("me@icloud.com"));
  assert.equal(recipientFor("abc@privaterelay.appleid.com", null), null);
  assert.equal(recipientFor("abc@privaterelay.appleid.com", { email_to: "real@x.com", email_to_verified: false }), null);
  assert.equal(recipientFor("abc@privaterelay.appleid.com", { email_to: "real@x.com", email_to_verified: true }), "real@x.com");
  assert.equal(recipientFor("me@gmail.com", null), "me@gmail.com");
  assert.equal(recipientFor("me@gmail.com", { email_to: "work@x.com", email_to_verified: true }), "work@x.com");
});

test("isValidEmail rejects header-injection and junk", () => {
  assert.ok(isValidEmail("a@b.co"));
  for (const bad of ["a@b", "a b@c.com", "a@b.com\r\nBcc: x@y.com", "a@b.com,c@d.com", "<a@b.com>", ""]) assert.ok(!isValidEmail(bad), bad);
});

import { mapRevenueCatEvent, planFromProduct, mapSubscriber, transferUserIds } from "../src/lib/revenuecat";

const UID = "123e4567-e89b-42d3-a456-426614174000";
const NOW = Date.UTC(2026, 11, 14);

test("revenuecat events map to subscription state", () => {
  const future = NOW + 30 * 86400_000;
  const base = { app_user_id: UID, product_id: "invoiceai_pro_monthly", expiration_at_ms: future, store: "APP_STORE", event_timestamp_ms: NOW };
  assert.equal(mapRevenueCatEvent({ ...base, type: "INITIAL_PURCHASE" }, NOW)?.status, "active");
  assert.equal(mapRevenueCatEvent({ ...base, type: "INITIAL_PURCHASE" }, NOW)?.planId, "pro");
  const cancelled = mapRevenueCatEvent({ ...base, type: "CANCELLATION" }, NOW);
  assert.equal(cancelled?.status, "active");
  assert.equal(cancelled?.cancelAtPeriodEnd, true);
  assert.equal(mapRevenueCatEvent({ ...base, type: "BILLING_ISSUE" }, NOW)?.status, "past_due");
  assert.equal(mapRevenueCatEvent({ ...base, type: "EXPIRATION", expiration_at_ms: NOW - 1 }, NOW)?.status, "canceled");
  // refund: cancellation with an expiry already in the past ends access now
  assert.equal(mapRevenueCatEvent({ ...base, type: "CANCELLATION", expiration_at_ms: NOW - 1 }, NOW)?.status, "canceled");
});

test("revenuecat ignores test, anonymous, non-App-Store and unknown events", () => {
  assert.equal(mapRevenueCatEvent({ type: "TEST", app_user_id: UID }, NOW), null);
  assert.equal(mapRevenueCatEvent({ type: "RENEWAL", app_user_id: "$RCAnonymousID:abc" }, NOW), null);
  assert.equal(mapRevenueCatEvent({ type: "RENEWAL", app_user_id: UID, store: "PLAY_STORE" }, NOW), null);
  assert.equal(mapRevenueCatEvent({ type: "TRANSFER", app_user_id: UID }, NOW), null);
  assert.equal(planFromProduct("com.x.starter.monthly"), "starter");
  assert.equal(planFromProduct("mystery"), null);
});

test("transfer events list both users", () => {
  const A = "123e4567-e89b-42d3-a456-426614174000", B = "223e4567-e89b-42d3-a456-426614174000";
  assert.deepEqual(transferUserIds({ type: "TRANSFER", transferred_from: [A], transferred_to: [B, "$RCAnonymousID:x"] }), [A, B]);
  assert.deepEqual(transferUserIds({ type: "RENEWAL", transferred_to: [B] }), []);
});

test("mapSubscriber derives state from RevenueCat subscriber record", () => {
  const id = "123e4567-e89b-42d3-a456-426614174000";
  const soon = new Date(NOW + 5 * 86400_000).toISOString();
  const past = new Date(NOW - 86400_000).toISOString();
  assert.equal(mapSubscriber(id, { starter_m: { store: "app_store", expires_date: soon } }, NOW).status, "active");
  assert.equal(mapSubscriber(id, { pro_m: { store: "app_store", expires_date: soon, unsubscribe_detected_at: past } }, NOW).cancelAtPeriodEnd, true);
  assert.equal(mapSubscriber(id, { pro_m: { store: "app_store", expires_date: soon, billing_issues_detected_at: past } }, NOW).status, "past_due");
  assert.equal(mapSubscriber(id, { pro_m: { store: "app_store", expires_date: past } }, NOW).status, "canceled");
  assert.equal(mapSubscriber(id, { x: { store: "stripe", expires_date: soon } }, NOW).status, "canceled");
  assert.equal(mapSubscriber(id, undefined, NOW).status, "canceled");
  // best (latest-expiring) subscription wins
  assert.equal(mapSubscriber(id, { starter_m: { store: "app_store", expires_date: past }, pro_m: { store: "app_store", expires_date: soon } }, NOW).planId, "pro");
});

test("product id fallback is segment-based", () => {
  assert.equal(planFromProduct("com.example.production.starter"), "starter");
  assert.equal(planFromProduct("app.pro.monthly"), "pro");
  assert.equal(planFromProduct("production"), null);
});

import { effectiveAppleStatus, pickSubscription } from "../src/lib/subscription";
test("expired apple rows stop granting access; active provider wins", () => {
  const past = new Date(NOW - 1000).toISOString(), soon = new Date(NOW + 100000).toISOString();
  assert.equal(effectiveAppleStatus("active", past, NOW), "canceled");
  assert.equal(effectiveAppleStatus("active", soon, NOW), "active");
  assert.equal(effectiveAppleStatus("past_due", past, NOW), "past_due");
  assert.equal(pickSubscription({ status: "past_due", n: "a" }, { status: "active", n: "s" })?.n, "s");
  assert.equal(pickSubscription({ status: "active", n: "a" }, { status: "active", n: "s" })?.n, "a");
  assert.equal(pickSubscription({ status: "canceled", n: "a" }, null)?.n, "a");
});
