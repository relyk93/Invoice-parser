"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { isPlanId, safeNext } from "@/lib/subscription";
import { isNativeIOS } from "@/lib/iap";

type Mode = "signin" | "signup" | "forgot" | "reset";

const inputStyle = {
  width: "100%", padding: "13px 16px", borderRadius: 14, border: "1.5px solid var(--border)",
  background: "var(--bg)", fontSize: 14, fontWeight: 500, color: "var(--text)", display: "block",
} as const;

const linkButton = { fontWeight: 700, color: "var(--accent)", background: "none", border: "none", cursor: "pointer", fontSize: 14 } as const;

const TITLES: Record<Mode, string> = {
  signin: "Sign in", signup: "Create account", forgot: "Send reset link", reset: "Set new password",
};

function AuthForm() {
  const params = useSearchParams();
  const rawPlan = params.get("plan");
  const plan = isPlanId(rawPlan) ? rawPlan : null;

  const nextPath = safeNext(params.get("next"));
  const [native, setNative] = useState(false);
  useEffect(() => setNative(isNativeIOS()), []);
  const [mode, setMode] = useState<Mode>(params.get("reset") ? "reset" : "signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(
    params.get("error") === "link_expired" ? "That link has expired. Request a new one." : null
  );
  const [info, setInfo] = useState<string | null>(null);
  const [signupDone, setSignupDone] = useState(false);

  function continueAfterAuth() {
    // Full navigation so the server sees the fresh session cookie and Stripe can redirect.
    window.location.href = plan ? `/api/stripe/checkout?plan=${plan}` : nextPath;
  }

  async function signInWithProvider(provider: "google" | "apple") {
    setError(null);
    const { error } = await supabase.auth.signInWithOAuth({
      provider,
      options: { redirectTo: `${window.location.origin}/api/auth/callback?${plan ? `plan=${plan}` : `next=${encodeURIComponent(nextPath)}`}` },
    });
    if (error) setError(error.message);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true); setError(null); setInfo(null);
    const origin = window.location.origin;

    try {
      if (mode === "signup") {
        const callback = `${origin}/api/auth/callback?${plan ? `plan=${plan}` : `next=${encodeURIComponent(nextPath)}`}`;
        const { data, error } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: callback } });
        if (error) { setError(error.message); return; }
        if (data.session) { continueAfterAuth(); return; } // email confirmation is off
        setSignupDone(true);
        return;
      }

      if (mode === "forgot") {
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: `${origin}/api/auth/callback?next=${encodeURIComponent(plan ? `/auth?reset=1&plan=${plan}` : "/auth?reset=1")}`,
        });
        if (error) { setError(error.message); return; }
        setInfo("If an account exists for that email, a reset link is on its way.");
        return;
      }

      if (mode === "reset") {
        const { error } = await supabase.auth.updateUser({ password });
        if (error) { setError(error.message); return; }
        continueAfterAuth();
        return;
      }

      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) { setError(error.message); return; }
      continueAfterAuth();
    } catch {
      setError("Network error. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }

  if (signupDone) {
    return (
      <div role="status" style={{ background: "var(--surface)", borderRadius: 28, padding: "40px 32px", border: "1.5px solid var(--border)", boxShadow: "var(--card-shadow-lg)", textAlign: "center" }}>
        <div style={{ fontSize: 40, marginBottom: 16 }} aria-hidden>📬</div>
        <h2 style={{ fontWeight: 800, fontSize: "1.2rem", color: "var(--text)", marginBottom: 10 }}>Check your email</h2>
        <p style={{ fontSize: 14, color: "var(--muted)", lineHeight: 1.6, marginBottom: 20 }}>
          We sent a confirmation link to <strong style={{ color: "var(--text)" }}>{email}</strong>.
          {plan ? " Click it and we'll take you straight to checkout." : " Click it to activate your account."}
        </p>
        <button type="button" onClick={() => { setSignupDone(false); setMode("signin"); }} style={linkButton}>
          Back to sign in →
        </button>
      </div>
    );
  }

  const labelStyle = { display: "block", fontSize: 13, fontWeight: 700, color: "var(--muted)", marginBottom: 7 } as const;

  return (
    <form onSubmit={handleSubmit} style={{ background: "var(--surface)", borderRadius: 28, padding: "36px 28px", border: "1.5px solid var(--border)", boxShadow: "var(--card-shadow-lg)", display: "flex", flexDirection: "column", gap: 16 }}>
      {plan && mode !== "reset" && (
        <p style={{ margin: 0, padding: "10px 14px", borderRadius: 14, background: "var(--accent-light)", color: "var(--accent)", fontSize: 13, fontWeight: 700, textAlign: "center" }}>
          Next up: checkout for the {plan === "pro" ? "Pro" : "Starter"} plan
        </p>
      )}

      {(mode === "signin" || mode === "signup") && (
        <>
          {!native && <button type="button" onClick={() => signInWithProvider("google")} style={{ width: "100%", padding: "13px", borderRadius: 999, border: "1.5px solid var(--border)", background: "var(--surface)", color: "var(--text)", fontWeight: 700, fontSize: 14, cursor: "pointer" }}>
            Continue with Google
          </button>}
          <button type="button" onClick={() => signInWithProvider("apple")} style={{ width: "100%", padding: "13px", borderRadius: 999, border: "1.5px solid #000", background: "#000", color: "#fff", fontWeight: 700, fontSize: 14, cursor: "pointer" }}>
            <span aria-hidden="true">&#63743;</span> Continue with Apple
          </button>
          <p style={{ textAlign: "center", margin: 0, fontSize: 12, color: "var(--muted)" }}>or use email</p>
        </>
      )}

      {mode !== "reset" && (
        <div>
          <label htmlFor="email" style={labelStyle}>Email</label>
          <input id="email" name="email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" style={inputStyle} />
        </div>
      )}

      {mode !== "forgot" && (
        <div>
          <label htmlFor="password" style={labelStyle}>{mode === "reset" ? "New password" : "Password"}</label>
          <input id="password" name="password" type="password" required minLength={8} autoComplete={mode === "signin" ? "current-password" : "new-password"} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 8 characters" style={inputStyle} />
        </div>
      )}

      <div aria-live="polite">
        {error && (
          <div role="alert" style={{ padding: "12px 16px", borderRadius: 14, background: "#fef2f2", border: "1px solid #fecaca", color: "#b91c1c", fontSize: 13, fontWeight: 600 }}>
            {error}
          </div>
        )}
        {info && (
          <div role="status" style={{ padding: "12px 16px", borderRadius: 14, background: "#f0fdf4", border: "1px solid #86efac", color: "#15803d", fontSize: 13, fontWeight: 600 }}>
            {info}
          </div>
        )}
      </div>

      <button type="submit" disabled={loading} style={{ width: "100%", padding: "14px", borderRadius: 999, background: "var(--text)", color: "#fff", fontWeight: 800, fontSize: 15, border: "none", cursor: loading ? "not-allowed" : "pointer", opacity: loading ? 0.6 : 1, boxShadow: "0 4px 14px rgba(0,0,0,0.15)", marginTop: 4 }}>
        {loading ? "Loading…" : TITLES[mode]}
      </button>

      {mode === "signin" && (
        <p style={{ textAlign: "center", margin: 0 }}>
          <button type="button" onClick={() => { setMode("forgot"); setError(null); }} style={{ ...linkButton, color: "var(--muted)", fontSize: 13 }}>
            Forgot password?
          </button>
        </p>
      )}

      {mode !== "reset" && (
        <p style={{ textAlign: "center", fontSize: 14, color: "var(--muted)", margin: 0 }}>
          {mode === "signup" ? "Already have one? " : mode === "forgot" ? "Remembered it? " : "No account? "}
          <button type="button" onClick={() => { setMode(mode === "signin" ? "signup" : "signin"); setError(null); setInfo(null); }} style={linkButton}>
            {mode === "signin" ? "Sign up free" : "Sign in"}
          </button>
        </p>
      )}
    </form>
  );
}

export default function AuthPage() {
  return (
    <div style={{ minHeight: "100vh", background: "var(--bg)", display: "flex", alignItems: "center", justifyContent: "center", padding: "48px 1.25rem", position: "relative", overflow: "hidden" }}>
      <div style={{ position: "absolute", top: -200, left: "50%", transform: "translateX(-50%)", width: 600, height: 600, borderRadius: "50%", background: "radial-gradient(circle, rgba(37,99,235,0.07) 0%, transparent 70%)", pointerEvents: "none" }} />

      <div style={{ width: "100%", maxWidth: 400, position: "relative" }}>
        <div style={{ textAlign: "center", marginBottom: 32 }}>
          <Link href="/" style={{ fontWeight: 900, fontSize: 22, letterSpacing: "-0.03em", color: "var(--text)", textDecoration: "none" }}>
            Invoice<span style={{ color: "var(--accent)" }}>AI</span>
          </Link>
          <p style={{ color: "var(--muted)", marginTop: 8, fontSize: 14 }}>Sign in or create an account to continue</p>
        </div>
        <Suspense>
          <AuthForm />
        </Suspense>
      </div>
    </div>
  );
}
