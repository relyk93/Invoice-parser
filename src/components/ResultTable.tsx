"use client";

import { useState } from "react";
import type { ParsedInvoice } from "@/types";
import { downloadXlsx } from "@/lib/xlsx";
import { exportFileName, formatMoney as fmt, toCsv, toTsv } from "@/lib/invoice";

interface Props { data: ParsedInvoice; }

const pill = { display: "flex", alignItems: "center", gap: 6, padding: "8px 18px", borderRadius: 999, border: "1.5px solid var(--border)", background: "var(--surface)", fontWeight: 700, fontSize: 13, color: "var(--text)", cursor: "pointer" } as const;

export default function ResultTable({ data }: Props) {
  const [copied, setCopied] = useState<"ok" | "fail" | null>(null);

  function exportCSV() {
    const blob = new Blob([toCsv(data)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = exportFileName(data); a.click();
    URL.revokeObjectURL(url);
  }

  async function copyForSheets() {
    try {
      await navigator.clipboard.writeText(toTsv(data));
      setCopied("ok");
    } catch {
      setCopied("fail");
    }
    setTimeout(() => setCopied(null), 2500);
  }

  const summaryRows = [
    { label: "Vendor", value: data.vendorName },
    { label: "Invoice #", value: data.invoiceNumber },
    { label: "Date", value: data.invoiceDate },
    { label: "Due", value: data.dueDate },
    { label: "Currency", value: data.currency },
    { label: "Subtotal", value: data.subtotal != null ? fmt(data.subtotal, data.currency) : null },
    { label: "Tax", value: data.tax != null ? fmt(data.tax, data.currency) : null },
    { label: "Notes", value: data.notes },
  ].filter((r) => r.value != null && r.value !== "" && r.value !== "—");

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <h2 style={{ fontWeight: 800, fontSize: "1.1rem", color: "var(--text)", margin: 0 }}>Extracted Data</h2>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button type="button" onClick={copyForSheets} style={pill} aria-live="polite">
            {copied === "ok" ? "✓ Copied" : copied === "fail" ? "Copy failed" : "Copy for spreadsheet"}
          </button>
          <button type="button" onClick={exportCSV} style={pill}>↓ CSV</button>
          <button type="button" onClick={() => downloadXlsx(data)} style={pill}>↓ Excel</button>
        </div>
      </div>

      {/* Summary rows */}
      <div style={{ borderRadius: 20, overflow: "hidden", border: "1.5px solid var(--border)" }}>
        {summaryRows.map(({ label, value }, i) => (
          <div key={label} style={{ display: "flex", gap: 12, padding: "12px 16px", fontSize: 14, background: i % 2 === 0 ? "var(--surface)" : "var(--bg)", borderBottom: i < summaryRows.length - 1 ? "1px solid var(--border)" : "none" }}>
            <span style={{ width: 88, flexShrink: 0, fontWeight: 600, color: "var(--muted)" }}>{label}</span>
            <span style={{ fontWeight: 600, color: "var(--text)", wordBreak: "break-all" }}>{value}</span>
          </div>
        ))}
      </div>

      {/* Line items */}
      {data.lineItems.length > 0 && (
        <div>
          <p style={{ fontSize: 11, fontWeight: 800, letterSpacing: "0.08em", color: "var(--muted)", textTransform: "uppercase", marginBottom: 10 }}>Line Items</p>
          <div style={{ borderRadius: 20, overflow: "hidden", border: "1.5px solid var(--border)" }}>
            <table aria-label="Line items" style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead>
                <tr style={{ background: "var(--bg)" }}>
                  {["Description", "Qty", "Unit Price", "Total"].map((h, i) => (
                    <th key={h} scope="col" style={{ padding: "10px 14px", fontWeight: 700, color: "var(--muted)", textAlign: i === 0 ? "left" : "right", borderBottom: "1px solid var(--border)" }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.lineItems.map((item, i) => (
                  <tr key={i} style={{ background: "var(--surface)", borderTop: "1px solid var(--border)" }}>
                    <td style={{ padding: "12px 14px", color: "var(--text)", fontWeight: 500 }}>{item.description}</td>
                    <td style={{ padding: "12px 14px", textAlign: "right", color: "var(--muted)" }}>{item.quantity ?? "—"}</td>
                    <td style={{ padding: "12px 14px", textAlign: "right", color: "var(--muted)" }}>{fmt(item.unitPrice, data.currency)}</td>
                    <td style={{ padding: "12px 14px", textAlign: "right", fontWeight: 700, color: "var(--text)" }}>{fmt(item.total, data.currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Total pill */}
      {data.total != null && (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "16px 20px", borderRadius: 999, background: "var(--text)" }}>
          <span style={{ fontWeight: 700, color: "rgba(255,255,255,0.7)", fontSize: 14 }}>Total</span>
          <span style={{ fontSize: "1.5rem", fontWeight: 900, color: "#fff", letterSpacing: "-0.03em" }}>{fmt(data.total, data.currency)}</span>
        </div>
      )}
    </div>
  );
}
