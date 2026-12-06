import "server-only";
import { promises as dns } from "node:dns";

// Anti-spam of the forms (tappa 13, Task 6, choice 5A+B): our checks always; Cloudflare Turnstile only when its keys
// are set (with the domain, docs/da-attivare.md). A stopped submission creates nothing: the form only counts it.

/** A person takes at least this long to fill in a form; a bot sends it at once. */
export const MIN_FILL_MS = 2000;

type MxLookup = (domain: string) => Promise<"yes" | "no" | "unknown">;

const cache = new Map<string, { answer: boolean; until: number }>();

const withTimeout = <T>(p: Promise<T>, ms: number) =>
  Promise.race([
    p,
    new Promise<never>((_, reject) =>
      setTimeout(
        () => reject(Object.assign(new Error("timeout"), { code: "ETIMEOUT" })),
        ms,
      ),
    ),
  ]);

/** Does the domain receive email? MX records, or an address when there are none (RFC 5321); null MX = no. */
const dnsLookup: MxLookup = async (domain) => {
  try {
    const mx = await withTimeout(dns.resolveMx(domain), 1500);
    if (mx.length === 0) return "unknown";
    return mx.every((r) => r.exchange === "" || r.exchange === ".")
      ? "no"
      : "yes";
  } catch (e) {
    const code = (e as { code?: string }).code;
    if (code === "ENOTFOUND" || code === "NXDOMAIN") return "no";
    if (code === "ENODATA") {
      try {
        const a = await withTimeout(dns.resolve4(domain), 1500);
        return a.length > 0 ? "yes" : "no";
      } catch (e2) {
        const c2 = (e2 as { code?: string }).code;
        return c2 === "ENODATA" || c2 === "ENOTFOUND" ? "no" : "unknown";
      }
    }
    // No network or a slow server: we cannot tell, so the person is not stopped.
    return "unknown";
  }
};

/** A server without a working DNS would call every domain missing: then nobody is stopped for the email. */
let dnsCheckedAt = 0;
let dnsOk = false;
async function dnsWorks(now: number): Promise<boolean> {
  if (now - dnsCheckedAt < 10 * 60_000) return dnsOk;
  dnsCheckedAt = now;
  try {
    dnsOk = (await withTimeout(dns.resolveMx("gmail.com"), 1500)).length > 0;
  } catch {
    dnsOk = false;
  }
  return dnsOk;
}

const checkedLookup: MxLookup = async (domain) => {
  const answer = await dnsLookup(domain);
  return answer === "no" && !(await dnsWorks(Date.now())) ? "unknown" : answer;
};

let lookup: MxLookup = checkedLookup;

/** Tests replace the lookup, so they never depend on the network. */
export function setMxLookup(fn: MxLookup | null) {
  lookup = fn ?? checkedLookup;
  cache.clear();
}

/** false only when we are sure the domain of the email does not exist or does not receive mail. */
export async function emailDomainReceives(
  email: string,
  now = Date.now(),
): Promise<boolean> {
  if (process.env.FORMS_EMAIL_CHECK === "off") return true;
  const domain = email.split("@")[1]?.toLowerCase();
  if (!domain) return false;
  const hit = cache.get(domain);
  if (hit && hit.until > now) return hit.answer;
  const answer = (await lookup(domain)) !== "no";
  cache.set(domain, { answer, until: now + 10 * 60_000 });
  if (cache.size > 5000) cache.delete(cache.keys().next().value!);
  return answer;
}

/** Turnstile is on only with both keys (choice 5B: ready but off until the domain). */
export function turnstileSiteKey(): string | null {
  const site = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
  return site && process.env.TURNSTILE_SECRET_KEY ? site : null;
}

export async function turnstilePasses(
  token: unknown,
  ip: string | null,
): Promise<boolean> {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret || !turnstileSiteKey()) return true;
  if (typeof token !== "string" || !token || token.length > 2048) return false;
  try {
    const body = new URLSearchParams({
      secret,
      response: token,
      ...(ip ? { remoteip: ip } : {}),
    });
    const r = await fetch(
      "https://challenges.cloudflare.com/turnstile/v0/siteverify",
      { method: "POST", body, signal: AbortSignal.timeout(4000) },
    );
    const j = (await r.json()) as { success?: boolean };
    return j.success === true;
  } catch {
    // Cloudflare unreachable: our own checks still apply, the person is not stopped.
    return true;
  }
}
