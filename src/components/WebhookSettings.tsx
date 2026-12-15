"use client";

import { useEffect, useState } from "react";

export default function WebhookSettings() {
  const [url, setUrl] = useState("");
  const [secret, setSecret] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch("/api/settings/webhook").then((r) => (r.ok ? r.json() : null)).then((d) => {
      if (d) { setUrl(d.url ?? ""); setSecret(d.secret); }
    }).catch(() => null);
  }, []);

  async function save(next: string | null) {
    setBusy(true); setMsg(null);
    try {
      const res = await fetch("/api/settings/webhook", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ url: next }) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { setMsg({ ok: false, text: d.error ?? "Couldn't save." }); return; }
      setSecret(d.secret); if (!d.url) setUrl("");
      setMsg({ ok: true, text: d.url ? "Saved." : "Webhook removed." });
    } catch {
      setMsg({ ok: false, text: "Network error. Please try again." });
    } finally {
      setBusy(false);
    }
  }

  async function test() {
    setBusy(true); setMsg(null);
    try {
      const res = await fetch("/api/settings/webhook", { method: "POST" });
      const d = await res.json().catch(() => ({}));
      setMsg(d.delivered ? { ok: true, text: "Test event delivered." } : { ok: false, text: d.error ?? "Delivery failed. Check the URL is reachable and returns 2xx." });
    } catch {
      setMsg({ ok: false, text: "Network error. Please try again." });
    } finally {
      setBusy(false);
    }
  }

  const btn = { padding: "9px 18px", borderRadius: 999, border: "1.5px solid var(--border)", background: "var(--surface)", fontWeight: 700, fontSize: 13, color: "var(--text)", cursor: "pointer" } as const;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <p style={{ margin: 0, fontSize: 13, color: "var(--muted)" }}>
        We&apos;ll POST every parsed invoice as JSON to this URL (works with Zapier &quot;Catch Hook&quot;, Make, n8n). Requests are signed with HMAC-SHA256 in <code>x-invoiceai-signature</code>.
      </p>
      <label htmlFor="webhook-url" style={{ fontSize: 13, fontWeight: 700, color: "var(--muted)" }}>Webhook URL</label>
      <input id="webhook-url" type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://hooks.zapier.com/hooks/catch/…" style={{ width: "100%", padding: "11px 14px", borderRadius: 14, border: "1.5px solid var(--border)", background: "var(--bg)", fontSize: 14 }} />
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button type="button" disabled={busy || !url} onClick={() => save(url)} style={btn}>Save</button>
        <button type="button" disabled={busy || !secret} onClick={test} style={btn}>Send test</button>
        {secret && <button type="button" disabled={busy} onClick={() => save(null)} style={{ ...btn, color: "#b91c1c" }}>Remove</button>}
      </div>
      {secret && <p style={{ margin: 0, fontSize: 12, color: "var(--muted)", wordBreak: "break-all" }}>Signing secret: <code>{secret}</code></p>}
      <div aria-live="polite">{msg && <p role={msg.ok ? "status" : "alert"} style={{ margin: 0, fontSize: 13, fontWeight: 600, color: msg.ok ? "#15803d" : "#b91c1c" }}>{msg.text}</p>}</div>
    </div>
  );
}
