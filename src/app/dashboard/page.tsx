"use client";

import { useCallback, useEffect, useRef, useState, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { PLANS } from "@/lib/plans";
import { accessState, effectiveAppleStatus, pickSubscription } from "@/lib/subscription";
import ParsePanel from "@/components/ParsePanel";
import ResultTable from "@/components/ResultTable";
import WebhookSettings from "@/components/WebhookSettings";
import EmailSettings from "@/components/EmailSettings";
import DeleteAccount from "@/components/DeleteAccount";
import NativePlanButtons from "@/components/NativePlanButtons";
import { isNativeIOS } from "@/lib/iap";
import type { ParseResult, Subscription } from "@/types";

const PAGE_SIZE = 50;
const card = { background: "var(--surface)", borderRadius: 24, border: "1.5px solid var(--border)", boxShadow: "var(--card-shadow)" } as const;
const APPLE_SUBSCRIPTIONS_URL = "itms-apps://apps.apple.com/account/subscriptions";
const pillLink = { padding: "10px 20px", borderRadius: 999, border: "1.5px solid var(--border)", fontWeight: 700, fontSize: 13, color: "var(--text)", textDecoration: "none", background: "var(--bg)" } as const;
const eyebrow = { fontSize: 11, fontWeight: 800, letterSpacing: "0.08em", color: "var(--muted)", textTransform: "uppercase", marginBottom: 6 } as const;

function Dashboard() {
  const router = useRouter();
  const params = useSearchParams();
  const justSubscribed = params.get("success") === "true";
  const emailStatus = params.get("email");

  const [history, setHistory] = useState<ParseResult[]>([]);
  const [selected, setSelected] = useState<ParseResult | null>(null);
  const [subscription, setSubscription] = useState<Subscription | null>(null);
  const [usage, setUsage] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyCount, setHistoryCount] = useState(0);
  const [refresh, setRefresh] = useState(0);
  const historyRequest = useRef(0);
  const [blockedMessage, setBlockedMessage] = useState<string | null>(null);
  const [native, setNative] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  useEffect(() => setNative(isNativeIOS()), []);
  const polls = useRef(0);

  const loadSubscription = useCallback(async (userId: string) => {
    const [stripeRes, appleRes] = await Promise.all([
      supabase.from("subscriptions").select("*").eq("user_id", userId).maybeSingle(),
      supabase.from("apple_subscriptions").select("*").eq("user_id", userId).maybeSingle(),
    ]);
    if (stripeRes.error) throw stripeRes.error;
    if (appleRes.error) throw appleRes.error;

    const stripeRow = stripeRes.data && {
      id: stripeRes.data.id, userId: stripeRes.data.user_id, stripeCustomerId: stripeRes.data.stripe_customer_id,
      stripeSubscriptionId: stripeRes.data.stripe_subscription_id, planId: stripeRes.data.plan_id, priceId: stripeRes.data.price_id,
      status: stripeRes.data.status, currentPeriodEnd: stripeRes.data.current_period_end,
      cancelAtPeriodEnd: !!stripeRes.data.cancel_at_period_end, provider: "stripe" as const, createdAt: stripeRes.data.created_at,
    };
    const appleRow = appleRes.data && {
      id: appleRes.data.user_id, userId: appleRes.data.user_id, stripeCustomerId: null, stripeSubscriptionId: null,
      planId: appleRes.data.plan_id, priceId: appleRes.data.product_id, status: effectiveAppleStatus(appleRes.data.status, appleRes.data.current_period_end) ?? "canceled",
      currentPeriodEnd: appleRes.data.current_period_end, cancelAtPeriodEnd: !!appleRes.data.cancel_at_period_end,
      provider: "apple" as const, createdAt: appleRes.data.updated_at,
    };
    // Same selection rule as the server (getEntitlement), so the UI never disagrees with what parsing allows.
    const next: Subscription | null = pickSubscription(appleRow ?? null, stripeRow ?? null);
    setSubscription(next);
    return next;
  }, []);

  const loadUsage = useCallback(async () => {
    const res = await fetch("/api/usage");
    if (res.ok) setUsage((await res.json()).usage);
  }, []);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { router.push("/auth"); return; }
      setUserId(user.id);

      await Promise.all([loadSubscription(user.id), loadUsage()]);
      setRefresh((n) => n + 1);
    } catch {
      setLoadError("We couldn't load your account. Your data is safe — please retry.");
    } finally {
      setLoading(false);
    }
  }, [router, loadSubscription, loadUsage]);

  useEffect(() => { load(); }, [load]);

  const state = accessState(subscription?.status);
  const plan = subscription ? PLANS.find((p) => p.id === subscription.planId) : null;
  const isActive = state === "active" && !!plan;
  const isApple = subscription?.provider === "apple" && (state === "active" || state === "past_due");
  const hasCustomer = !!subscription?.stripeCustomerId;

  // After Stripe checkout the webhook may land a moment after the redirect: poll briefly.
  useEffect(() => {
    if (!justSubscribed || loading || isActive || polls.current >= 10) return;
    const t = setTimeout(async () => {
      polls.current += 1;
      const { data: { user } } = await supabase.auth.getUser();
      if (user) await loadSubscription(user.id).catch(() => null);
    }, 2000);
    return () => clearTimeout(t);
  }, [justSubscribed, loading, isActive, subscription, loadSubscription]);

  const quotaFull = isActive && plan && plan.documentsPerMonth !== "unlimited" && (usage ?? 0) >= plan.documentsPerMonth;

  const cleanQuery = query.trim();
  useEffect(() => {
    const timer = setTimeout(() => setSearch(cleanQuery), 300);
    return () => clearTimeout(timer);
  }, [cleanQuery]);

  const loadHistory = useCallback(async (offset: number) => {
    const request = ++historyRequest.current;
    setHistoryLoading(true);
    try {
      let results = supabase.from("parse_results").select("*", { count: "exact" })
        .order("parsed_at", { ascending: false }).order("id", { ascending: false });
      if (search) {
        // Quote the value (so commas/parentheses are literal) and escape LIKE wildcards.
        const pattern = JSON.stringify(`%${search.replace(/[\\%_]/g, "\\$&")}%`);
        results = results.or(`file_name.ilike.${pattern},data->>vendorName.ilike.${pattern},data->>invoiceNumber.ilike.${pattern}`);
      }
      const { data, count, error } = await results.range(offset, offset + PAGE_SIZE - 1);
      if (request !== historyRequest.current) return;
      if (error) throw error;
      const page = (data ?? []).map((row) => ({
        id: row.id, userId: row.user_id, fileName: row.file_name, parsedAt: row.parsed_at, data: row.data,
      }));
      setHistory((items) => offset ? [...items, ...page] : page);
      setHistoryCount(count ?? 0);
    } catch {
      if (request === historyRequest.current) setLoadError("Couldn't load history. Please retry.");
    } finally {
      if (request === historyRequest.current) setHistoryLoading(false);
    }
  }, [search]);

  useEffect(() => {
    if (!refresh) return;
    setHistory([]);
    setHistoryCount(0);
    loadHistory(0);
    return () => { historyRequest.current += 1; };
  }, [refresh, loadHistory]);

  async function deleteResult(item: ParseResult) {
    if (!window.confirm(`Delete "${item.fileName}" from your history? This can't be undone.`)) return;
    const request = historyRequest.current;
    const { error } = await supabase.from("parse_results").delete().eq("id", item.id);
    if (error) { setLoadError("Couldn't delete that item. Please try again."); return; }
    if (request !== historyRequest.current) {
      setRefresh((n) => n + 1);
    } else {
      setHistoryCount((count) => count - 1);
      setHistory((h) => h.filter((x) => x.id !== item.id));
    }
    setSelected((s) => (s?.id === item.id ? null : s));
  }

  async function signOut() {
    await supabase.auth.signOut();
    window.location.href = "/";
  }

  const renewLine = subscription?.currentPeriodEnd
    ? `${subscription.cancelAtPeriodEnd ? "Cancels" : "Renews"} ${new Date(subscription.currentPeriodEnd).toLocaleDateString()}`
    : null;

  return (
    <div style={{ minHeight: "100vh", background: "var(--bg)" }}>
      <nav aria-label="Main" style={{ background: "rgba(255,255,255,0.85)", borderBottom: "1px solid var(--border)", backdropFilter: "blur(20px)", position: "sticky", top: 0, zIndex: 50 }}>
        <div style={{ maxWidth: 1100, margin: "0 auto", padding: "0 1.25rem", display: "flex", alignItems: "center", justifyContent: "space-between", height: 60 }}>
          <Link href="/" style={{ fontWeight: 900, fontSize: 18, letterSpacing: "-0.03em", color: "var(--text)", textDecoration: "none" }}>
            Invoice<span style={{ color: "var(--accent)" }}>AI</span>
          </Link>
          <button type="button" onClick={signOut} style={{ fontSize: 13, fontWeight: 600, color: "var(--muted)", background: "none", border: "none", cursor: "pointer" }}>
            Sign out
          </button>
        </div>
      </nav>

      <div style={{ maxWidth: 1100, margin: "0 auto", padding: "24px 1.25rem", display: "flex", flexDirection: "column", gap: 20 }}>
        {justSubscribed && (
          <div role="status" style={{ padding: "14px 20px", borderRadius: 16, background: isActive ? "#f0fdf4" : "#eff6ff", border: `1.5px solid ${isActive ? "#86efac" : "#bfdbfe"}`, color: isActive ? "#15803d" : "#1d4ed8", fontSize: 14, fontWeight: 700 }}>
            {isActive ? "✓ Subscription activated — you're all set!" : "Payment received — activating your subscription…"}
          </div>
        )}

        {emailStatus && (
          <div role={emailStatus === "verified" ? "status" : "alert"} style={{ padding: "14px 20px", borderRadius: 16, background: emailStatus === "verified" ? "#f0fdf4" : "#fef2f2", border: `1.5px solid ${emailStatus === "verified" ? "#86efac" : "#fecaca"}`, color: emailStatus === "verified" ? "#15803d" : "#b91c1c", fontSize: 14, fontWeight: 700 }}>
            {emailStatus === "verified" ? "✓ Email confirmed — parsed invoices will be sent there." : "That confirmation link is invalid or expired. Request a new one under Automations."}
          </div>
        )}

        {loadError && (
          <div role="alert" style={{ padding: "14px 20px", borderRadius: 16, background: "#fef2f2", border: "1.5px solid #fecaca", color: "#b91c1c", fontSize: 14, fontWeight: 700, display: "flex", justifyContent: "space-between", gap: 12, alignItems: "center" }}>
            <span>{loadError}</span>
            <button type="button" onClick={load} style={{ fontWeight: 800, color: "#b91c1c", background: "none", border: "1.5px solid #fecaca", borderRadius: 999, padding: "6px 14px", cursor: "pointer" }}>Retry</button>
          </div>
        )}

        {state === "past_due" && (
          <div role="alert" style={{ padding: "14px 20px", borderRadius: 16, background: "#fffbeb", border: "1.5px solid #fde68a", color: "#92400e", fontSize: 14, fontWeight: 700 }}>
            Your last payment failed, so parsing is paused. {isApple ? "Update your payment method in iPhone Settings → Apple ID → Subscriptions to continue." : native ? "Please resolve the billing issue to continue." : <><a href="/api/stripe/portal" style={{ color: "#92400e" }}>Update your payment method</a> to continue.</>}
          </div>
        )}

        {/* Plan card */}
        <section aria-label="Your plan" style={{ ...card, padding: "20px 24px", display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 16 }}>
          <div style={{ minWidth: 220 }}>
            <p style={eyebrow}>Your Plan</p>
            {loading ? (
              <p style={{ color: "var(--muted)", fontSize: 14, margin: 0 }}>Loading…</p>
            ) : isActive && plan ? (
              <>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                  <span style={{ fontWeight: 900, fontSize: "1.2rem", color: "var(--text)" }}>{plan.name}</span>
                  <span style={{ fontSize: 11, fontWeight: 800, padding: "3px 10px", borderRadius: 999, background: subscription?.cancelAtPeriodEnd ? "#fffbeb" : "#f0fdf4", color: subscription?.cancelAtPeriodEnd ? "#92400e" : "#15803d", border: `1px solid ${subscription?.cancelAtPeriodEnd ? "#fde68a" : "#86efac"}` }}>
                    {subscription?.cancelAtPeriodEnd ? "Canceling" : "Active"}
                  </span>
                </div>
                {plan.documentsPerMonth === "unlimited" ? (
                  <p style={{ fontSize: 13, color: "var(--muted)", margin: 0 }}>Unlimited documents · {usage ?? 0} parsed this month{renewLine && ` · ${renewLine}`}</p>
                ) : (
                  <>
                    <div role="progressbar" aria-label="Documents used this month" aria-valuemin={0} aria-valuemax={plan.documentsPerMonth} aria-valuenow={usage ?? 0} style={{ height: 8, borderRadius: 999, background: "var(--border)", overflow: "hidden", maxWidth: 260 }}>
                      <div style={{ width: `${Math.min(100, ((usage ?? 0) / plan.documentsPerMonth) * 100)}%`, height: "100%", background: quotaFull ? "#dc2626" : "var(--accent)" }} />
                    </div>
                    <p style={{ fontSize: 13, color: "var(--muted)", margin: "6px 0 0" }}>{usage ?? "–"} / {plan.documentsPerMonth} docs this month{renewLine && ` · ${renewLine}`}</p>
                  </>
                )}
              </>
            ) : (
              <>
                <p style={{ fontWeight: 700, color: "var(--text)", fontSize: "1.05rem", margin: 0 }}>{state === "canceled" ? "Subscription ended" : state === "past_due" ? "Payment needed" : "No active plan"}</p>
                <p style={{ fontSize: 13, color: "var(--muted)", margin: "4px 0 0" }}>Subscribe to start parsing invoices</p>
              </>
            )}
          </div>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", justifyContent: "flex-end" }}>
            {native ? (
              /* Inside the iOS app, billing must go through Apple: no Stripe links or mentions. */
              isApple ? (
                <a href={APPLE_SUBSCRIPTIONS_URL} style={pillLink}>Manage subscription</a>
              ) : !loading && !isActive && state !== "past_due" && userId ? (
                <NativePlanButtons userId={userId} />
              ) : null
            ) : isApple ? (
              isActive && <span style={{ fontSize: 12, color: "var(--muted)", maxWidth: 260, textAlign: "right" }}>Subscribed through the App Store. Manage it in iPhone Settings → Apple ID → Subscriptions.</span>
            ) : (
              <>
                {isActive && plan?.id === "starter" && (
                  <a href="/api/stripe/portal" style={{ ...pillLink, color: "#fff", background: "var(--accent)", border: "none" }}>Upgrade to Pro</a>
                )}
                {hasCustomer && <a href="/api/stripe/portal" style={pillLink}>Manage billing</a>}
                {!loading && !isActive && state !== "past_due" && (
                  <>
                    <a href="/api/stripe/checkout?plan=starter" style={pillLink}>Starter · $12/mo</a>
                    <a href="/api/stripe/checkout?plan=pro" style={{ ...pillLink, color: "#fff", background: "var(--text)", border: "none" }}>Pro · $29/mo</a>
                  </>
                )}
              </>
            )}
          </div>
        </section>

        {/* Upload */}
        <section aria-label="Parse an invoice" style={{ ...card, padding: 24 }}>
          <h2 style={{ margin: "0 0 14px", fontSize: "1.05rem", fontWeight: 800, color: "var(--text)" }}>Parse an invoice</h2>
          {!loading && !isActive ? (
            <p style={{ margin: 0, fontSize: 14, color: "var(--muted)" }}>Choose a plan above to start parsing.</p>
          ) : (
            <ParsePanel
              disabled={!!quotaFull}
              disabledMessage={(
                <p role="alert" style={{ margin: 0, fontSize: 14, color: "#92400e", fontWeight: 600 }}>
                  You&apos;ve used all {plan?.documentsPerMonth} documents this month. {native ? (isApple ? <a href={APPLE_SUBSCRIPTIONS_URL} style={{ color: "var(--accent)", fontWeight: 700 }}>Upgrade to Pro</a> : "Upgrade to Pro") : isApple ? "Upgrade to Pro in iPhone Settings" : <a href="/api/stripe/portal" style={{ color: "var(--accent)", fontWeight: 700 }}>Upgrade to Pro</a>} for unlimited.
                </p>
              )}
              onUnauthenticated={() => router.push("/auth")}
              onBlocked={setBlockedMessage}
              onParsed={() => { load(); }}
            />
          )}
          {blockedMessage && <p role="alert" style={{ color: "#b91c1c", fontSize: 13, fontWeight: 600 }}>{blockedMessage}</p>}
        </section>

        {isActive && (
          <details style={{ ...card, padding: "16px 24px" }}>
            <summary style={{ cursor: "pointer", fontWeight: 800, fontSize: "1.05rem", color: "var(--text)" }}>Automations (email, Zapier / webhook)</summary>
            <div style={{ marginTop: 14 }}><EmailSettings /><WebhookSettings /></div>
          </details>
        )}

        {/* History + selected */}
        <button
          type="button"
          onClick={() => setShowHistory(!showHistory)}
          aria-expanded={showHistory}
          className="mobile-history-btn"
          style={{ display: "none", width: "100%", padding: "12px", borderRadius: 999, border: "1.5px solid var(--border)", background: "var(--surface)", fontWeight: 700, fontSize: 14, color: "var(--text)", cursor: "pointer" }}
        >
          {showHistory ? "Hide history" : `View history (${historyCount})`}
        </button>
        <style>{`
          @media (max-width: 640px) {
            .mobile-history-btn { display: block !important; }
            .history-layout { flex-direction: column; }
            .sidebar { display: none; width: 100% !important; }
            .sidebar.open { display: block !important; }
          }
        `}</style>

        <div className="history-layout" style={{ display: "flex", gap: 16, alignItems: "flex-start" }}>
          <aside className={`sidebar${showHistory ? " open" : ""}`} aria-label="History" style={{ width: 260, flexShrink: 0 }}>
            <p style={eyebrow}>History</p>
            <input
              type="search" aria-label="Search history" placeholder="Search file, vendor, invoice #"
              value={query} onChange={(e) => setQuery(e.target.value)}
              style={{ width: "100%", padding: "10px 14px", borderRadius: 999, border: "1.5px solid var(--border)", background: "var(--surface)", fontSize: 13, marginBottom: 10 }}
            />
            {(loading || historyLoading) && <p style={{ fontSize: 13, color: "var(--muted)" }}>Loading…</p>}
            {!loading && !historyLoading && historyCount === 0 && (
              <p style={{ fontSize: 13, color: "var(--muted)" }}>{search ? "No matches." : "No parses yet. Drop your first invoice above."}</p>
            )}
            <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 8 }}>
              {history.map((item) => {
                const on = selected?.id === item.id;
                return (
                  <li key={item.id} style={{ display: "flex", gap: 6, alignItems: "stretch" }}>
                    <button
                      type="button"
                      onClick={() => { setSelected(item); setShowHistory(false); }}
                      aria-current={on}
                      style={{ flex: 1, minWidth: 0, textAlign: "left", padding: "12px 14px", borderRadius: 16, cursor: "pointer", background: on ? "var(--accent-light)" : "var(--surface)", border: `1.5px solid ${on ? "var(--accent-mid)" : "var(--border)"}` }}
                    >
                      <span style={{ display: "block", fontWeight: 700, fontSize: 13, color: on ? "var(--accent)" : "var(--text)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {item.data.vendorName || item.fileName}
                      </span>
                      <span style={{ display: "block", fontSize: 12, color: "var(--muted)", marginTop: 3 }}>
                        {item.data.invoiceNumber ? `#${item.data.invoiceNumber} · ` : ""}{new Date(item.parsedAt).toLocaleDateString()}
                      </span>
                    </button>
                    <button type="button" disabled={historyLoading} onClick={() => deleteResult(item)} aria-label={`Delete ${item.fileName}`} style={{ border: "1.5px solid var(--border)", background: "var(--surface)", borderRadius: 16, padding: "0 10px", cursor: "pointer", color: "var(--muted)", fontSize: 16 }}>
                      ×
                    </button>
                  </li>
                );
              })}
            </ul>
            {history.length < historyCount && (
              <button type="button" disabled={historyLoading || cleanQuery !== search} onClick={() => loadHistory(history.length)}
                style={{ width: "100%", marginTop: 10, padding: 10, borderRadius: 999, border: "1.5px solid var(--border)", background: "var(--surface)", color: "var(--text)", fontWeight: 700 }}>
                Load more
              </button>
            )}
          </aside>

          <main style={{ flex: 1, minWidth: 0 }}>
            {selected ? (
              <div style={{ ...card, padding: 24, overflowX: "auto" }}>
                <p style={{ fontSize: 12, color: "var(--muted)", margin: "0 0 12px" }}>{selected.fileName} · {new Date(selected.parsedAt).toLocaleString()}</p>
                <ResultTable data={selected.data} />
              </div>
            ) : (
              <div style={{ ...card, padding: 48, textAlign: "center" }}>
                <p style={{ fontWeight: 700, color: "var(--muted)", margin: 0 }}>Select a past result to view or export it</p>
              </div>
            )}
          </main>
        </div>

        <details style={{ ...card, padding: "16px 24px" }}>
          <summary style={{ cursor: "pointer", fontWeight: 800, fontSize: "1.05rem", color: "#b91c1c" }}>Delete account</summary>
          <div style={{ marginTop: 14 }}><DeleteAccount appleSubscription={isApple && isActive} /></div>
        </details>

        <p style={{ textAlign: "center", fontSize: 12, color: "var(--muted)", margin: "4px 0 0" }}>
          <Link href="/privacy" style={{ color: "var(--muted)" }}>Privacy</Link> · <Link href="/terms" style={{ color: "var(--muted)" }}>Terms</Link>
        </p>
      </div>
    </div>
  );
}

export default function DashboardPage() {
  return <Suspense><Dashboard /></Suspense>;
}
