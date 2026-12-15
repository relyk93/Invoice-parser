"use client";

import { useState } from "react";

export default function DeleteAccount({ appleSubscription = false }: { appleSubscription?: boolean }) {
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    setBusy(true); setError(null);
    try {
      const res = await fetch("/api/account/delete", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ confirm }) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { setError(d.error ?? "Couldn't delete your account."); return; }
      window.location.href = "/?deleted=1";
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <p style={{ margin: 0, fontSize: 13, color: "var(--muted)" }}>
        This cancels your subscription immediately and permanently deletes your account, your parsed-invoice history and your settings. It can&apos;t be undone.
      </p>
      {appleSubscription && (
        <p role="note" style={{ margin: 0, fontSize: 13, color: "#92400e", fontWeight: 600 }}>
          Your subscription is billed by Apple, and deleting your account does <strong>not</strong> stop it. Cancel it first in iPhone Settings → Apple ID → Subscriptions.
        </p>
      )}
      <label htmlFor="delete-confirm" style={{ fontSize: 13, fontWeight: 700, color: "var(--muted)" }}>Type DELETE to confirm</label>
      <input id="delete-confirm" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="off" style={{ maxWidth: 240, padding: "10px 14px", borderRadius: 14, border: "1.5px solid var(--border)", background: "var(--bg)", fontSize: 14 }} />
      <div>
        <button type="button" disabled={busy || confirm !== "DELETE"} onClick={remove} style={{ padding: "10px 20px", borderRadius: 999, border: "none", background: "#b91c1c", color: "#fff", fontWeight: 800, fontSize: 13, cursor: busy || confirm !== "DELETE" ? "not-allowed" : "pointer", opacity: confirm !== "DELETE" ? 0.5 : 1 }}>
          {busy ? "Deleting…" : "Delete my account"}
        </button>
      </div>
      <div aria-live="polite">{error && <p role="alert" style={{ margin: 0, fontSize: 13, fontWeight: 600, color: "#b91c1c" }}>{error}</p>}</div>
    </div>
  );
}
