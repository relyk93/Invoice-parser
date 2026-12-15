"use client";

import { useState } from "react";
import UploadZone from "@/components/UploadZone";
import ResultTable from "@/components/ResultTable";
import { prepareUpload } from "@/lib/compressImage";
import type { ParsedInvoice } from "@/types";

interface Props {
  disabled?: boolean;
  disabledMessage?: React.ReactNode;
  /** Called after a successful parse (e.g. to refresh history/usage). */
  onParsed?: (info: { id?: string; fileName: string; parsedAt?: string; data: ParsedInvoice; saved: boolean }) => void;
  /** Called when the API says the user isn't signed in. */
  onUnauthenticated?: () => void;
  /** Called when the API says the plan blocks parsing (402). */
  onBlocked?: (message: string) => void;
}

export default function ParsePanel({ disabled, disabledMessage, onParsed, onUnauthenticated, onBlocked }: Props) {
  const [result, setResult] = useState<ParsedInvoice | null>(null);
  const [fileName, setFileName] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function handleFile(file: File) {
    setLoading(true); setError(null); setNotice(null); setResult(null);
    try {
      const upload = await prepareUpload(file);
      const formData = new FormData();
      formData.append("file", upload);
      const res = await fetch("/api/parse", { method: "POST", body: formData });
      // Platform errors (e.g. 413 from the host) may not be JSON.
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        if (res.status === 401) { onUnauthenticated?.(); return; }
        const message = body?.error ?? (res.status === 413 ? "File exceeds the 4 MB limit." : "Parse failed. Please try again.");
        if (res.status === 402) onBlocked?.(message);
        setError(message);
        return;
      }
      setResult(body.result);
      setFileName(file.name);
      if (body.saved === false) setNotice("Parsed, but we couldn't save this to your history. Export it now to keep it.");
      onParsed?.({ id: body.id, fileName: file.name, parsedAt: body.parsedAt, data: body.result, saved: body.saved !== false });
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : "Network error. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {disabled && disabledMessage}
      <UploadZone onFile={handleFile} loading={loading} disabled={disabled} />
      <div aria-live="assertive">
        {error && (
          <div role="alert" style={{ padding: "12px 16px", borderRadius: 16, background: "#fef2f2", border: "1px solid #fecaca", color: "#b91c1c", fontSize: 14, fontWeight: 600 }}>
            {error}
          </div>
        )}
        {notice && (
          <div role="status" style={{ padding: "12px 16px", borderRadius: 16, background: "#fffbeb", border: "1px solid #fde68a", color: "#92400e", fontSize: 14, fontWeight: 600 }}>
            {notice}
          </div>
        )}
      </div>
      {result && (
        <div style={{ background: "var(--surface)", borderRadius: 24, border: "1.5px solid var(--border)", boxShadow: "var(--card-shadow)", padding: 24, textAlign: "left" }}>
          <p style={{ fontSize: 12, color: "var(--muted)", margin: "0 0 12px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{fileName}</p>
          <ResultTable data={result} />
        </div>
      )}
    </div>
  );
}
