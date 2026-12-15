"use client";

import { useEffect, useState } from "react";
import { getPlanPrices, purchasePlan, restorePurchases } from "@/lib/iap";
import type { PlanId } from "@/types";

const btn = { padding: "10px 20px", borderRadius: 999, border: "1.5px solid var(--border)", fontWeight: 700, fontSize: 13, color: "var(--text)", background: "var(--bg)", cursor: "pointer" } as const;

/** iOS-only purchase buttons (Apple In-App Purchase). On the web the dashboard uses Stripe checkout instead. */
export default function NativePlanButtons({ userId }: { userId: string }) {
  const [prices, setPrices] = useState<Partial<Record<PlanId, string>> | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    getPlanPrices(userId).then(setPrices).catch(() => { setPrices({}); setMessage({ ok: false, text: "Plans couldn't be loaded. Please try again later." }); });
  }, [userId]);

  async function run(fn: () => Promise<boolean>, none?: string) {
    setBusy(true); setMessage(null);
    try {
      const done = await fn();
      if (done) window.location.href = "/dashboard?success=true"; // dashboard polls until the server shows the plan
      else if (none) setMessage({ ok: false, text: none });
    } catch (err) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : "Purchase failed. Please try again." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8, alignItems: "flex-end" }}>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", justifyContent: "flex-end" }}>
        {prices === null && <span style={{ fontSize: 13, color: "var(--muted)" }}>Loading plans…</span>}
        {prices?.starter && <button type="button" disabled={busy} onClick={() => run(() => purchasePlan(userId, "starter"))} style={btn}>Starter · {prices.starter}</button>}
        {prices?.pro && <button type="button" disabled={busy} onClick={() => run(() => purchasePlan(userId, "pro"))} style={{ ...btn, background: "var(--text)", color: "#fff", border: "none" }}>Pro · {prices.pro}</button>}
        <button type="button" disabled={busy} onClick={() => run(() => restorePurchases(userId), "No active purchases found for this Apple ID.")} style={btn}>Restore purchases</button>
      </div>
      <p style={{ margin: 0, fontSize: 11, color: "var(--muted)", maxWidth: 360, textAlign: "right" }}>
        Payment is charged to your Apple ID and renews monthly until canceled in Settings → Apple ID → Subscriptions.
      </p>
      <div aria-live="polite">{message && <p role={message.ok ? "status" : "alert"} style={{ margin: 0, fontSize: 12, color: message.ok ? "#15803d" : "#b91c1c", fontWeight: 600 }}>{message.text}</p>}</div>
    </div>
  );
}
