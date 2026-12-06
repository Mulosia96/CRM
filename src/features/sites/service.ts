import "server-only";
import { and, desc, eq, isNull, lt, or } from "drizzle-orm";
import { adminDb } from "@/db/admin";
import { withUserDb, type Tx } from "@/db/client";
import { siteKeys } from "@/db/schema";
import { recordAudit } from "@/features/audit/record";
import {
  requirePermission,
  type Action,
  type Area,
} from "@/features/members/permissions";
import { fail, ok, type ActionResult } from "@/lib/action-result";
import type { ServiceCtx } from "@/lib/service-ctx";
import { generateSiteKey, hashSiteKey, keyFromHeader } from "./keys";

export type SiteKeyRow = {
  id: string;
  name: string;
  prefix: string;
  createdAt: Date;
  lastUsedAt: Date | null;
  revokedAt: Date | null;
};

export async function listSiteKeys(
  tx: Tx,
  accountId: string,
): Promise<SiteKeyRow[]> {
  return tx
    .select({
      id: siteKeys.id,
      name: siteKeys.name,
      prefix: siteKeys.prefix,
      createdAt: siteKeys.createdAt,
      lastUsedAt: siteKeys.lastUsedAt,
      revokedAt: siteKeys.revokedAt,
    })
    .from(siteKeys)
    .where(eq(siteKeys.accountId, accountId))
    .orderBy(desc(siteKeys.createdAt));
}

/** What a role needs to create a site key (the key can do all of this through the API). */
export const SITE_KEY_GRANTS: [Area, Action][] = [
  ["sites", "edit"],
  ["orders", "edit"],
  ["loyalty_desk", "edit"],
];

/** Creates a key and returns it in clear, the only time it is ever available. */
export async function createSiteKeyFor(
  ctx: ServiceCtx,
  name: string,
): Promise<ActionResult<{ id: string; key: string }>> {
  // A key records sales and gives points: whoever creates it must be allowed to do the same.
  for (const [area, action] of SITE_KEY_GRANTS) {
    const denied = requirePermission(ctx, area, action);
    if (denied) return denied;
  }
  const label = name.trim().slice(0, 80);
  if (!label)
    return fail(
      "Dai un nome alla chiave, per esempio il nome del sito",
      "invalid",
    );
  const k = generateSiteKey();
  return withUserDb(ctx.userId, async (tx) => {
    const [row] = await tx
      .insert(siteKeys)
      .values({
        accountId: ctx.accountId,
        name: label,
        prefix: k.prefix,
        keyHash: k.hash,
        createdBy: ctx.userId,
      })
      .returning({ id: siteKeys.id });
    await recordAudit(tx, {
      accountId: ctx.accountId,
      actorUserId: ctx.userId,
      action: "site_key_created",
      details: { name: label, prefix: k.prefix },
    });
    return ok({ id: row.id, key: k.key });
  });
}

export async function revokeSiteKeyFor(
  ctx: ServiceCtx,
  id: string,
): Promise<ActionResult<null>> {
  const denied = requirePermission(ctx, "sites", "edit");
  if (denied) return denied;
  return withUserDb(ctx.userId, async (tx) => {
    const revoked = await tx
      .update(siteKeys)
      .set({ revokedAt: new Date() })
      .where(
        and(
          eq(siteKeys.accountId, ctx.accountId),
          eq(siteKeys.id, id),
          isNull(siteKeys.revokedAt),
        ),
      )
      .returning({ prefix: siteKeys.prefix });
    if (revoked.length === 0) return fail("Chiave non trovata", "not_found");
    await recordAudit(tx, {
      accountId: ctx.accountId,
      actorUserId: ctx.userId,
      action: "site_key_revoked",
      details: { prefix: revoked[0].prefix },
    });
    return ok(null);
  });
}

const LAST_USED_EVERY_MS = 60_000;

/**
 * Account of a valid, not revoked site key from an "Authorization: Bearer …" header.
 * System lookup (adminDb): the account is not known until the key is found.
 */
export async function authenticateSiteKey(
  authorization: string | null,
): Promise<{ accountId: string; keyId: string } | null> {
  const key = keyFromHeader(authorization);
  if (!key) return null;
  const [row] = await adminDb
    .select({
      id: siteKeys.id,
      accountId: siteKeys.accountId,
      revokedAt: siteKeys.revokedAt,
    })
    .from(siteKeys)
    .where(eq(siteKeys.keyHash, hashSiteKey(key)));
  if (!row || row.revokedAt) return null;
  const now = new Date();
  await adminDb
    .update(siteKeys)
    .set({ lastUsedAt: now })
    .where(
      and(
        eq(siteKeys.id, row.id),
        or(
          isNull(siteKeys.lastUsedAt),
          lt(siteKeys.lastUsedAt, new Date(now.getTime() - LAST_USED_EVERY_MS)),
        ),
      ),
    );
  return { accountId: row.accountId, keyId: row.id };
}
