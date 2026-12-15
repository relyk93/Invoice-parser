"use client";

import { useEffect, useState } from "react";

interface State {
  available: boolean; enabled: boolean; accountEmail: string | null; isRelay: boolean;
  customAddress: string | null; pendingAddress: string | null; recipient: string | null;
}

const btn = { padding: "9px 18px", borderRadius: 999, border: "1.5px solid var(--border)", background: "var(--surface)", fontWeight: 700, fontSize: 13, color: "var(--text)", cursor: "pointer" } as const;

export default function EmailSettings() {
  const [state, setState] = useState<State | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [address, setAddress] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = () => {
    setLoadFailed(false);
    fetch("/api/settings/email")
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d: State) => { setState(d); setAddress(d.pendingAddress ?? d.customAddress ?? ""); })
      .catch(() => setLoadFailed(true));
  };
  useEffect(load, []);

  async function call(method: "PUT" | "POST", body?: unknown) {
    setBusy(true); setMsg(null);
    try {
      const res = await fetch("/api/settings/email", { method, headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
      const d = await res.json().catch(() => ({}));
      return { ok: res.ok, d };
    } catch {
      setMsg({ ok: false, text: "Network error. Please try again." });
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function toggle(enabled: boolean) {
    const r = await call("PUT", { enabled });
    if (!r) return;
    if (!r.ok) { setMsg({ ok: false, text: r.d.error ?? "Couldn't save." }); return; }
    setState((s) => (s ? { ...s, enabled: r.d.enabled } : s));
  }

  async function saveAddress(next: string | null) {
    const r = await call("PUT", { address: next });
    if (!r) return;
    if (!r.ok) { setMsg({ ok: false, text: r.d.error ?? "Couldn't save." }); return; }
    setMsg({ ok: true, text: next ? `We sent a confirmation link to ${next}. Open it to finish.` : "Address removed." });
    load();
  }

  async function sendTest() {
    const r = await call("POST");
    if (!r) return;
    setMsg(r.ok ? { ok: true, text: `Test email sent to ${r.d.to}.` } : { ok: false, text: r.d.error ?? "Couldn't send. Check the server's email settings." });
  }

  if (loadFailed) {
    return (
      <p role="alert" style={{ margin: "0 0 18px", fontSize: 13, color: "#b91c1c", fontWeight: 600 }}>
        Couldn&apos;t load email settings. <button type="button" onClick={load} style={{ background: "none", border: "none", color: "var(--accent)", fontWeight: 700, cursor: "pointer" }}>Retry</button>
      </p>
    );
  }
  if (!state) return null;

  const needsAddress = state.isRelay && !state.customAddress;
  const pending = !!state.pendingAddress;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 18 }}>
      <label style={{ display: "flex", gap: 10, alignItems: "center", fontSize: 14, fontWeight: 700, color: "var(--text)" }}>
        <input type="checkbox" checked={state.enabled} disabled={busy || (!state.available && !state.enabled)} onChange={(e) => toggle(e.target.checked)} />
        Email me each parsed invoice
      </label>
      {!state.available && <p style={{ margin: 0, fontSize: 12, color: "var(--muted)" }}>Email isn&apos;t enabled on this server yet.</p>}

      <p style={{ margin: 0, fontSize: 13, color: "var(--muted)" }}>
        {state.recipient ? <>Sending to <strong style={{ color: "var(--text)" }}>{state.recipient}</strong>.</> : "No address to send to yet."}
        {needsAddress && " Your account uses Apple's Hide My Email, which can't receive these emails, so add a real address below."}
      </p>

      <label htmlFor="results-address" style={{ fontSize: 13, fontWeight: 700, color: "var(--muted)" }}>Send results to a different address</label>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <input id="results-address" type="email" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="you@example.com" style={{ flex: 1, minWidth: 200, padding: "10px 14px", borderRadius: 14, border: "1.5px solid var(--border)", background: "var(--bg)", fontSize: 14 }} />
        <button type="button" disabled={busy || !address || !state.available || address.trim() === state.customAddress} onClick={() => saveAddress(address.trim())} style={btn}>
          {pending ? "Resend confirmation" : "Confirm by email"}
        </button>
        {(state.customAddress || state.pendingAddress) && <button type="button" disabled={busy} onClick={() => saveAddress(null)} style={{ ...btn, color: "#b91c1c" }}>Remove</button>}
      </div>
      {pending && <p style={{ margin: 0, fontSize: 12, color: "#92400e", fontWeight: 600 }}>Waiting for you to confirm {state.pendingAddress}. The link expires after an hour.{state.customAddress ? ` Until then we keep using ${state.customAddress}.` : ""}</p>}

      {state.recipient && <div><button type="button" disabled={busy || !state.available} onClick={sendTest} style={btn}>Send test email</button></div>}
      <div aria-live="polite">{msg && <p role={msg.ok ? "status" : "alert"} style={{ margin: 0, fontSize: 13, fontWeight: 600, color: msg.ok ? "#15803d" : "#b91c1c" }}>{msg.text}</p>}</div>
    </div>
  );
}
