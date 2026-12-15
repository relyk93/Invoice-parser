"use client";

import { useEffect, useState } from "react";

export default function EmailSettings() {
  const [state, setState] = useState<{ available: boolean; enabled: boolean; address: string | null } | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const [loadFailed, setLoadFailed] = useState(false);

  const load = () => {
    setLoadFailed(false);
    fetch("/api/settings/email")
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then(setState)
      .catch(() => setLoadFailed(true));
  };
  useEffect(load, []);

  async function toggle(enabled: boolean) {
    setBusy(true); setMsg(null);
    try {
      const res = await fetch("/api/settings/email", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ enabled }) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { setMsg({ ok: false, text: d.error ?? "Couldn't save." }); return; }
      setState((s) => (s ? { ...s, enabled: d.enabled } : s));
    } catch {
      setMsg({ ok: false, text: "Network error. Please try again." });
    } finally {
      setBusy(false);
    }
  }

  async function sendTest() {
    setBusy(true); setMsg(null);
    try {
      const res = await fetch("/api/settings/email", { method: "POST" });
      const d = await res.json().catch(() => ({}));
      setMsg(res.ok ? { ok: true, text: `Test email sent to ${state?.address}.` } : { ok: false, text: d.error ?? "Couldn't send. Check the server's email settings." });
    } catch {
      setMsg({ ok: false, text: "Network error. Please try again." });
    } finally {
      setBusy(false);
    }
  }

  if (loadFailed) {
    return (
      <p role="alert" style={{ margin: "0 0 18px", fontSize: 13, color: "#b91c1c", fontWeight: 600 }}>
        Couldn&apos;t load email settings. <button type="button" onClick={load} style={{ background: "none", border: "none", color: "var(--accent)", fontWeight: 700, cursor: "pointer" }}>Retry</button>
      </p>
    );
  }
  if (!state) return null;
  const btn = { padding: "9px 18px", borderRadius: 999, border: "1.5px solid var(--border)", background: "var(--surface)", fontWeight: 700, fontSize: 13, color: "var(--text)", cursor: "pointer" } as const;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 18 }}>
      <label style={{ display: "flex", gap: 10, alignItems: "center", fontSize: 14, fontWeight: 700, color: "var(--text)" }}>
        <input type="checkbox" checked={state.enabled} disabled={busy || (!state.available && !state.enabled)} onChange={(e) => toggle(e.target.checked)} />
        Email me each parsed invoice{state.address ? ` (${state.address})` : ""}
      </label>
      {!state.available && <p style={{ margin: 0, fontSize: 12, color: "var(--muted)" }}>Email isn&apos;t enabled on this server yet.</p>}
      {state.enabled && <div><button type="button" disabled={busy} onClick={sendTest} style={btn}>Send test email</button></div>}
      <div aria-live="polite">{msg && <p role={msg.ok ? "status" : "alert"} style={{ margin: 0, fontSize: 13, fontWeight: 600, color: msg.ok ? "#15803d" : "#b91c1c" }}>{msg.text}</p>}</div>
    </div>
  );
}
