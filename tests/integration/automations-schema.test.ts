import { beforeEach, describe, expect, test } from "vitest";
import { eq, sql } from "drizzle-orm";
import { adminDb } from "@/db/admin";
import { withMailDb, withUserDb } from "@/db/client";
import {
  automationEmails,
  automationEnrollments,
  automations,
  automationStepRuns,
  contacts,
  emailMessages,
  emailSettings,
  notifications,
} from "@/db/schema";
import {
  createTestAccount,
  createTestUser,
  memberWithRole,
  resetDb,
} from "./helpers";

/** The message of the database error (drizzle wraps it in `cause`). */
async function dbError(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (e) {
    const err = e as { message: string; cause?: { message?: string } };
    return err.cause?.message ?? err.message;
  }
  throw new Error("nessun errore");
}

let a: string;
let b: string;
let ownerA: string;
let ownerB: string;
let collaboratore: string;
let anna: string;
let autoA: string;
let enrollA: string;

async function seed(accountId: string, contactId: string, userId: string) {
  const [au] = await adminDb
    .insert(automations)
    .values({
      accountId,
      name: "Benvenuto",
      kind: "sequence",
      trigger: { type: "list_joined", listId: null },
    })
    .returning({ id: automations.id });
  await adminDb
    .insert(automationEmails)
    .values({
      accountId,
      automationId: au.id,
      name: "Prima",
      subject: "Ciao",
      blocks: [],
    });
  const [en] = await adminDb
    .insert(automationEnrollments)
    .values({ accountId, automationId: au.id, contactId, entryKey: "once" })
    .returning({ id: automationEnrollments.id });
  await adminDb
    .insert(automationStepRuns)
    .values({ accountId, enrollmentId: en.id, stepId: "s1", outcome: "sent" });
  await adminDb
    .insert(notifications)
    .values({ accountId, userId, title: "Chiama Anna" });
  return { automationId: au.id, enrollmentId: en.id };
}

beforeEach(async () => {
  await resetDb();
  const oa = await createTestUser();
  ownerA = oa.userId;
  a = (await createTestAccount(oa.userId)).accountId;
  const ob = await createTestUser();
  ownerB = ob.userId;
  b = (await createTestAccount(ob.userId)).accountId;
  const u = await createTestUser();
  await memberWithRole(a, u.userId, "collaboratore");
  collaboratore = u.userId;
  const [c] = await adminDb
    .insert(contacts)
    .values({ accountId: a, firstName: "Anna", email: "anna@example.com" })
    .returning({ id: contacts.id });
  anna = c.id;
  const s = await seed(a, anna, ownerA);
  autoA = s.automationId;
  enrollA = s.enrollmentId;
});

const TABLES = {
  automations,
  automationEmails,
  automationEnrollments,
  automationStepRuns,
  notifications,
};

describe("the new tables are separated by account", () => {
  for (const [name, table] of Object.entries(TABLES)) {
    test(`${name}: the other account reads nothing, the owner reads its rows`, async () => {
      expect(await withUserDb(ownerB, (tx) => tx.select().from(table))).toEqual(
        [],
      );
      expect(
        (await withUserDb(ownerA, (tx) => tx.select().from(table))).length,
      ).toBeGreaterThan(0);
    });
    test(`${name}: the worker of the other account reads nothing`, async () => {
      expect(await withMailDb(b, (tx) => tx.select().from(table))).toEqual([]);
      expect(
        (await withMailDb(a, (tx) => tx.select().from(table))).length,
      ).toBeGreaterThan(0);
    });
  }

  test("a colleague does not read the notifications of someone else", async () => {
    expect(
      await withUserDb(collaboratore, (tx) => tx.select().from(notifications)),
    ).toEqual([]);
  });

  test("users never write enrollments, steps done or signals", async () => {
    await expect(
      withUserDb(ownerA, (tx) =>
        tx
          .insert(automationEnrollments)
          .values({
            accountId: a,
            automationId: autoA,
            contactId: anna,
            entryKey: "x",
          }),
      ),
    ).rejects.toThrow();
    await expect(
      withUserDb(ownerA, (tx) =>
        tx
          .insert(automationStepRuns)
          .values({
            accountId: a,
            enrollmentId: enrollA,
            stepId: "s2",
            outcome: "x",
          }),
      ),
    ).rejects.toThrow();
    await expect(
      withUserDb(ownerA, (tx) =>
        tx.execute(sql`select * from automation_signals`),
      ),
    ).rejects.toThrow();
  });

  test("a user marks a notification as read but changes nothing else", async () => {
    await withUserDb(ownerA, (tx) =>
      tx.update(notifications).set({ readAt: new Date() }),
    );
    const [n] = await adminDb.select().from(notifications);
    expect(n.readAt).not.toBeNull();
    await expect(
      withUserDb(ownerA, (tx) =>
        tx.update(notifications).set({ title: "Altro" }),
      ),
    ).rejects.toThrow();
  });
});

describe("switching on needs the permission to send", () => {
  test("an automation is born a draft", async () => {
    expect(
      await dbError(
        withUserDb(ownerA, (tx) =>
          tx
            .insert(automations)
            .values({
              accountId: a,
              name: "X",
              kind: "trigger",
              trigger: {},
              status: "active",
            }),
        ),
      ),
    ).toMatch(/bozza/);
  });

  test("the Collaboratore (edit without send) cannot switch it on, even writing SQL", async () => {
    expect(
      await dbError(
        withUserDb(collaboratore, (tx) =>
          tx
            .update(automations)
            .set({ status: "active" })
            .where(eq(automations.id, autoA)),
        ),
      ),
    ).toMatch(/permesso di accendere/);
    // but can edit the draft
    await withUserDb(collaboratore, (tx) =>
      tx
        .update(automations)
        .set({ name: "Benvenuto nuovo" })
        .where(eq(automations.id, autoA)),
    );
  });

  test("the owner switches it on; an active automation cannot be deleted", async () => {
    await withUserDb(ownerA, (tx) =>
      tx
        .update(automations)
        .set({ status: "active" })
        .where(eq(automations.id, autoA)),
    );
    expect(
      await dbError(
        withUserDb(ownerA, (tx) =>
          tx.delete(automations).where(eq(automations.id, autoA)),
        ),
      ),
    ).toMatch(/spenta o in bozza/);
  });
});

describe("never twice", () => {
  test("one email per enrollment and step", async () => {
    const row = {
      accountId: a,
      contactId: anna,
      toEmail: "anna@example.com",
      kind: "automation" as const,
      subject: "Ciao",
      enrollmentId: enrollA,
      stepId: "s1",
    };
    await adminDb.insert(emailMessages).values(row);
    await expect(adminDb.insert(emailMessages).values(row)).rejects.toThrow();
  });

  test("one enrollment per automation, person and entry key", async () => {
    await expect(
      adminDb
        .insert(automationEnrollments)
        .values({
          accountId: a,
          automationId: autoA,
          contactId: anna,
          entryKey: "once",
        }),
    ).rejects.toThrow();
    await adminDb
      .insert(automationEnrollments)
      .values({
        accountId: a,
        automationId: autoA,
        contactId: anna,
        entryKey: "2027",
      });
  });
});

describe("email settings for the automations", () => {
  test("defaults: advice 3 a week, window 8–21", async () => {
    const [s] = await adminDb
      .insert(emailSettings)
      .values({ accountId: a })
      .returning();
    expect([s.weeklyAdvice, s.sendFromHour, s.sendToHour]).toEqual([3, 8, 21]);
  });

  test("advice 0 and a window that closes before it opens are refused", async () => {
    await expect(
      adminDb.insert(emailSettings).values({ accountId: a, weeklyAdvice: 0 }),
    ).rejects.toThrow();
    await expect(
      adminDb
        .insert(emailSettings)
        .values({ accountId: a, sendFromHour: 21, sendToHour: 8 }),
    ).rejects.toThrow();
  });
});
