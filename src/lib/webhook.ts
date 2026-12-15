import { createHmac, randomBytes } from "node:crypto";
import { lookup } from "node:dns/promises";
import dns from "node:dns";
import https from "node:https";
import { isIP } from "node:net";

/** True for loopback, private, link-local, CGNAT and other non-public addresses. */
export function isPrivateAddress(ip: string): boolean {
  if (ip.includes(":")) {
    const v = ip.toLowerCase();
    if (v.startsWith("::ffff:")) {
      const rest = v.slice(7);
      if (rest.includes(".")) return isPrivateAddress(rest);
      // URL parser normalises ::ffff:10.0.0.1 to ::ffff:a00:1 (two hex groups)
      const [hi, lo] = rest.split(":").map((g) => parseInt(g, 16));
      if (Number.isNaN(hi) || Number.isNaN(lo)) return true;
      return isPrivateAddress(`${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`);
    }
    return v === "::1" || v === "::" || v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe8") || v.startsWith("fe9") || v.startsWith("fea") || v.startsWith("feb");
  }
  const [a, b] = ip.split(".").map(Number);
  return (
    a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127) || a >= 224
  );
}

/** Validate a user-supplied webhook URL: https only, no credentials, public host. */
export async function assertSafeWebhookUrl(raw: string): Promise<URL> {
  let url: URL;
  try { url = new URL(raw); } catch { throw new Error("That isn't a valid URL."); }
  if (url.protocol !== "https:") throw new Error("Webhook URLs must start with https://");
  if (url.username || url.password) throw new Error("Webhook URLs can't contain credentials.");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) {
    throw new Error("That host isn't allowed.");
  }
  const addrs = isIP(host) ? [{ address: host }] : await lookup(host, { all: true }).catch(() => []);
  if (addrs.length === 0) throw new Error("We couldn't resolve that host.");
  if (addrs.some((a) => isPrivateAddress(a.address))) throw new Error("That host isn't allowed.");
  return url;
}

export function newWebhookSecret(): string {
  return "whsec_" + randomBytes(24).toString("hex");
}

export function signPayload(secret: string, timestamp: string, body: string): string {
  return createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");
}

/**
 * POST an event to a user's webhook. Never throws; returns whether it was delivered.
 * The address check happens inside the socket's DNS lookup, so the connection is made to
 * exactly the address that was validated (no DNS-rebinding window). Redirects aren't followed.
 */
export async function deliverWebhook(urlStr: string, secret: string, event: string, payload: unknown): Promise<boolean> {
  try {
    const url = await assertSafeWebhookUrl(urlStr);
    const body = JSON.stringify({ event, data: payload });
    const timestamp = String(Math.floor(Date.now() / 1000));
    return await new Promise<boolean>((resolve) => {
      const req = https.request(
        url,
        {
          method: "POST",
          timeout: 8000,
          headers: {
            "content-type": "application/json",
            "content-length": Buffer.byteLength(body),
            "x-invoiceai-timestamp": timestamp,
            "x-invoiceai-signature": `sha256=${signPayload(secret, timestamp, body)}`,
          },
          lookup: (hostname, options, cb) => {
            dns.lookup(hostname, { ...options, all: true }, (err, addresses) => {
              if (err) return (cb as (e: Error | null) => void)(err);
              const list = addresses as dns.LookupAddress[];
              const bad = list.find((a) => isPrivateAddress(a.address));
              if (bad || list.length === 0) return (cb as (e: Error | null) => void)(new Error("Blocked address"));
              // Node may ask for all addresses (autoSelectFamily) or just one.
              if (options.all) (cb as unknown as (e: null, a: dns.LookupAddress[]) => void)(null, list);
              else (cb as (e: null, address: string, family: number) => void)(null, list[0].address, list[0].family);
            });
          },
        },
        (res) => { res.resume(); resolve((res.statusCode ?? 500) >= 200 && (res.statusCode ?? 500) < 300); }
      );
      req.on("timeout", () => req.destroy(new Error("timeout")));
      req.on("error", (err) => { console.error("Webhook delivery failed:", err.message); resolve(false); });
      req.end(body);
    });
  } catch (err) {
    console.error("Webhook delivery failed:", err);
    return false;
  }
}
