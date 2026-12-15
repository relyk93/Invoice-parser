import type { Metadata } from "next";
import LegalPage from "@/components/LegalPage";

export const metadata: Metadata = { title: "Terms of Service — InvoiceAI" };

export default function Terms() {
  return (
    <LegalPage title="Terms of Service" updated="December 2026">
      <p>By using InvoiceAI you agree to these terms.</p>

      <h2>The service</h2>
      <p>InvoiceAI uses AI to extract data from documents you upload. Results are generated automatically and <strong>can contain errors</strong>. Check them before relying on them for accounting, tax or payments.</p>

      <h2>Your account and content</h2>
      <p>You&apos;re responsible for your account and for having the right to upload the documents you submit. You keep ownership of your documents and the extracted data. Don&apos;t upload anything unlawful or use the service to disrupt it.</p>

      <h2>Plans and billing</h2>
      <p>Paid plans renew monthly until canceled. Starter includes 50 documents per month and Pro is unlimited. Cancel any time from Manage billing; access continues until the end of the period you paid for. Deleting your account cancels your subscription immediately. Unless required by law, payments for a period already started aren&apos;t refunded.</p>

      <h2>Availability</h2>
      <p>We work to keep the service running but don&apos;t guarantee uninterrupted or error-free operation, and we may change or discontinue features.</p>

      <h2>Liability</h2>
      <p>The service is provided &quot;as is&quot;. To the extent permitted by law, we aren&apos;t liable for indirect or consequential losses, or for decisions made from extracted data. Our total liability is limited to the amount you paid us in the 12 months before the claim.</p>

      <h2>Ending these terms</h2>
      <p>You can stop using the service and delete your account at any time. We may suspend accounts that break these terms.</p>
    </LegalPage>
  );
}
