"use client";

import { useCallback, useRef } from "react";
import { useDropzone } from "react-dropzone";
import { MAX_RAW_IMAGE_BYTES, MAX_UPLOAD_BYTES } from "@/lib/compressImage";

interface Props {
  onFile: (file: File) => void;
  loading: boolean;
  disabled?: boolean;
}

const ACCEPTED = {
  "application/pdf": [".pdf"],
  "image/jpeg": [".jpg", ".jpeg"],
  "image/png": [".png"],
  "image/webp": [".webp"],
};

export default function UploadZone({ onFile, loading, disabled }: Props) {
  const cameraRef = useRef<HTMLInputElement>(null);
  const onDrop = useCallback((accepted: File[]) => { if (accepted[0]) onFile(accepted[0]); }, [onFile]);

  const { getRootProps, getInputProps, isDragActive, fileRejections } = useDropzone({
    onDrop, accept: ACCEPTED, multiple: false, disabled: loading || disabled,
    // Images are shrunk in the browser before upload; PDFs can't be, so they keep the 4 MB cap.
    validator: (f) =>
      f.type === "application/pdf" && f.size > MAX_UPLOAD_BYTES ? { code: "file-too-large", message: "That PDF is over 4 MB. Try compressing it or exporting fewer pages." }
      : f.size > MAX_RAW_IMAGE_BYTES ? { code: "file-too-large", message: "That image is over 30 MB. Try a smaller photo." } : null,
  });
  const rejection = fileRejections[0]?.errors[0];
  const rejectionMessage = rejection
    ? rejection.code === "file-too-large" ? rejection.message : "Unsupported file. Use PDF, JPG, PNG or WebP."
    : null;

  return (
    <div
      {...getRootProps({ "aria-label": "Upload an invoice: drop a file or press Enter to browse", "aria-busy": loading, "aria-disabled": loading || disabled })}
      style={{
        borderRadius: 20,
        border: `2px dashed ${isDragActive ? "var(--accent)" : "var(--border)"}`,
        padding: "40px 24px",
        textAlign: "center",
        cursor: loading || disabled ? "not-allowed" : "pointer",
        background: isDragActive ? "var(--accent-light)" : "var(--bg)",
        transition: "all 0.2s ease",
        transform: isDragActive ? "scale(1.01)" : "scale(1)",
        opacity: loading || disabled ? 0.7 : 1,
      }}
    >
      <input {...getInputProps()} />

      {loading ? (
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 16 }}>
          <div style={{ width: 48, height: 48, borderRadius: "50%", border: "3px solid var(--border)", borderTopColor: "var(--accent)", animation: "spin 0.8s linear infinite" }} />
          <div>
            <p role="status" style={{ fontWeight: 700, color: "var(--text)", margin: 0 }}>Extracting data…</p>
            <p style={{ fontSize: 13, color: "var(--muted)", margin: "4px 0 0" }}>Claude AI is reading your invoice</p>
          </div>
          <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 16 }}>
          <div style={{ width: 56, height: 56, borderRadius: 16, background: "var(--accent-light)", border: "1.5px solid var(--accent-mid)", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <svg width="24" height="24" fill="none" stroke="var(--accent)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
              <path d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5m-13.5-9L12 3m0 0l4.5 4.5M12 3v13.5" />
            </svg>
          </div>

          <div>
            <p style={{ fontWeight: 800, fontSize: "1.05rem", color: "var(--text)", margin: 0 }}>
              {isDragActive ? "Drop it!" : "Drop your invoice here"}
            </p>
            <p style={{ fontSize: 13, color: "var(--muted)", margin: "4px 0 0" }}>PDF (up to 4 MB), or a JPG, PNG or WebP photo (we shrink large photos automatically)</p>
            {rejectionMessage && <p role="alert" style={{ fontSize: 13, color: "#b91c1c", fontWeight: 700, margin: "8px 0 0" }}>{rejectionMessage}</p>}
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 12, width: "100%", maxWidth: 240 }}>
            <div style={{ flex: 1, height: 1, background: "var(--border)" }} />
            <span style={{ fontSize: 12, color: "var(--muted)", fontWeight: 600 }}>or</span>
            <div style={{ flex: 1, height: 1, background: "var(--border)" }} />
          </div>

          <button
            type="button"
            tabIndex={-1}
            style={{ padding: "10px 28px", borderRadius: 999, fontWeight: 700, fontSize: 14, color: "#fff", background: "var(--accent)", border: "none", cursor: "pointer", boxShadow: "var(--btn-shadow)" }}
          >
            Browse files
          </button>

          {/* Opens the phone camera directly (falls back to the photo picker on desktop). */}
          <input
            ref={cameraRef} type="file" accept="image/*" capture="environment" hidden
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) onFile(f); }}
          />
          <button
            type="button"
            disabled={disabled}
            onClick={(e) => { e.stopPropagation(); cameraRef.current?.click(); }}
            style={{ padding: "10px 28px", borderRadius: 999, fontWeight: 700, fontSize: 14, color: "var(--text)", background: "var(--surface)", border: "1.5px solid var(--border)", cursor: "pointer" }}
          >
            📷 Take a photo
          </button>
        </div>
      )}
    </div>
  );
}
