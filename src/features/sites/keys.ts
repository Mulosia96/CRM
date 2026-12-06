import { createHash, randomBytes } from "node:crypto";

const PREFIX = "crm_site_";

/** A new site key: shown once to the owner; only its hash and first 12 characters are stored. */
export function generateSiteKey(): {
  key: string;
  prefix: string;
  hash: string;
} {
  const key = PREFIX + randomBytes(32).toString("base64url");
  return { key, prefix: key.slice(0, 12), hash: hashSiteKey(key) };
}

export function hashSiteKey(key: string): string {
  return createHash("sha256").update(key).digest("hex");
}

/** The key from an "Authorization: Bearer crm_site_…" header, or null. */
export function keyFromHeader(authorization: string | null): string | null {
  const match = /^Bearer\s+(crm_site_[A-Za-z0-9_-]{43})$/.exec(
    authorization?.trim() ?? "",
  );
  return match ? match[1] : null;
}
