import { rateLimit } from "@/lib/rate-limit";

const PER_ADDRESS = 10;
const PER_FORM = 60;

/**
 * Address of the visitor. Headers set by the proxy in front of the server come first
 * (Cloudflare overwrites them); in X-Forwarded-For only the last hop is the proxy's own,
 * the values before it are whatever the visitor sent.
 */
export function clientIp(request: Request): string {
  const h = request.headers;
  const proxy = h.get("cf-connecting-ip") || h.get("true-client-ip");
  if (proxy) return proxy.trim();
  const hops = (h.get("x-forwarded-for") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return hops.at(-1) || h.get("x-real-ip")?.trim() || "sconosciuto";
}

/** At most 10 submissions a minute per address and form, and 60 a minute per form whoever sends them. */
export function allowFormSubmission(formId: string, ip: string): boolean {
  if (!rateLimit(`form:${formId}:${ip}`, PER_ADDRESS, 60_000)) return false;
  return rateLimit(`form:${formId}`, PER_FORM, 60_000);
}
