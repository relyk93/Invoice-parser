import type { ParsedInvoice } from "@/types";
import { exportFileName, safeCell } from "./invoice";

/** Build an .xlsx and trigger a download. xlsx is loaded on demand to keep the page light. */
export async function downloadXlsx(data: ParsedInvoice) {
  const XLSX = await import("xlsx");
  const summary: (string | number | null)[][] = [
    ["Field", "Value"],
    ["Vendor", safeCell(data.vendorName ?? "")],
    ["Invoice #", safeCell(data.invoiceNumber ?? "")],
    ["Invoice Date", safeCell(data.invoiceDate ?? "")],
    ["Due Date", safeCell(data.dueDate ?? "")],
    ["Currency", safeCell(data.currency ?? "")],
    ["Subtotal", data.subtotal],
    ["Tax", data.tax],
    ["Total", data.total],
    ["Notes", safeCell(data.notes ?? "")],
  ];
  const items: (string | number | null)[][] = [
    ["Description", "Quantity", "Unit Price", "Line Total"],
    ...data.lineItems.map((li) => [safeCell(li.description), li.quantity, li.unitPrice, li.total]),
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(summary), "Invoice");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(items), "Line items");
  XLSX.writeFile(wb, exportFileName(data).replace(/\.csv$/, ".xlsx"));
}
