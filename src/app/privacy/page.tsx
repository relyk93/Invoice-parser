import type { Metadata } from "next";
import LegalPage from "@/components/LegalPage";

export const metadata: Metadata = { title: "Privacy Policy — InvoiceAI" };

export default function Privacy() {
  return (
    <LegalPage title="Privacy Policy" updated="December 2026">
      <p>InvoiceAI extracts data from invoices and receipts you upload. This page explains what we handle and who else touches it.</p>

      <h2>What we collect</h2>
      <ul>
        <li><strong>Account:</strong> your email address and sign-in method (email and password, Google or Apple).</li>
        <li><strong>Your documents:</strong> the file you upload is sent for extraction and <strong>is not stored by us</strong>. We keep only the extracted data (vendor, dates, line items, totals) in your history.</li>
        <li><strong>Usage:</strong> a count of documents parsed each month, to apply your plan limit.</li>
        <li><strong>Billing:</strong> your plan and subscription status. Card details are handled by Stripe and never reach our servers.</li>
        <li><strong>Optional settings:</strong> a webhook URL and signing secret, and an email address for results, if you turn those on.</li>
      </ul>

      <h2>Who processes it</h2>
      <ul>
        <li><strong>Anthropic</strong> reads your uploaded document to extract its fields, under its API terms.</li>
        <li><strong>Supabase</strong> hosts accounts and your saved history.</li>
        <li><strong>Stripe</strong> processes payments and subscriptions.</li>
        <li><strong>Your email provider</strong> (only if you enable result emails) delivers those messages.</li>
        <li><strong>Your webhook endpoint</strong> (only if you set one) receives each parsed invoice you send it to.</li>
      </ul>
      <p>We don&apos;t sell your data or use it for advertising.</p>

      <h2>Your choices</h2>
      <ul>
        <li>Delete individual results from your history at any time.</li>
        <li>Delete your whole account in the dashboard (Delete account). This cancels billing and permanently removes your history and settings.</li>
        <li>Turn off result emails or remove your webhook at any time.</li>
      </ul>

      <h2>Security</h2>
      <p>Data is encrypted in transit. Access to your history is limited to your account.</p>

      <h2>Changes</h2>
      <p>If this policy changes materially we&apos;ll update the date above.</p>
    </LegalPage>
  );
}
