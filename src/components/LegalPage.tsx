import Link from "next/link";

export default function LegalPage({ title, updated, children }: { title: string; updated: string; children: React.ReactNode }) {
  const contact = process.env.NEXT_PUBLIC_SUPPORT_EMAIL;
  return (
    <div style={{ background: "var(--bg)", minHeight: "100vh", padding: "48px 1.25rem" }}>
      <article style={{ maxWidth: 720, margin: "0 auto", background: "var(--surface)", borderRadius: 24, border: "1px solid var(--border)", padding: "32px 28px", lineHeight: 1.65, color: "var(--text)", fontSize: 15 }}>
        <Link href="/" style={{ fontWeight: 900, color: "var(--text)", textDecoration: "none" }}>Invoice<span style={{ color: "var(--accent)" }}>AI</span></Link>
        <h1 style={{ fontSize: "1.8rem", fontWeight: 900, letterSpacing: "-0.03em", margin: "16px 0 4px" }}>{title}</h1>
        <p style={{ color: "var(--muted)", margin: "0 0 24px", fontSize: 13 }}>Last updated {updated}</p>
        {children}
        <h2 style={{ fontSize: "1.1rem", marginTop: 28 }}>Contact</h2>
        <p>{contact ? <>Questions? Email <a href={`mailto:${contact}`}>{contact}</a>.</> : "Questions? Use the contact details on the app listing."}</p>
      </article>
    </div>
  );
}
