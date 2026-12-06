import "server-only";
import { and, asc, eq, sql } from "drizzle-orm";
import { withMailDb, type Tx } from "@/db/client";
import {
  accounts,
  automations,
  contacts,
  deals,
  emailMessages,
  eventPeople,
  events,
  notifications,
  salesPipelines,
  salesStages,
  tasks,
  type FormActions,
} from "@/db/schema";
import { enroll, type AutomationRow } from "@/features/automations/engine";
import type { EmailContent } from "@/features/email/blocks";
import { applyMerge } from "@/features/email/merge";
import { STAGE_RANK, type Stage } from "@/features/stages/stages";
import { addDays, romeDay } from "@/lib/rome-time";

// What happens after a submission (tappa 13, Task 2). It runs with the mail role, like the steps of the automations:
// the site role only writes the person, and nothing here can reach another account.

export type AfterSubmit = {
  accountId: string;
  formId: string;
  formName: string;
  contactId: string;
  email: string | null;
  actions: FormActions;
};

export async function runFormActions(
  a: AfterSubmit,
  now = new Date(),
): Promise<void> {
  const act = a.actions;
  if (
    !act.stage &&
    !act.automationId &&
    !act.task &&
    !act.thankYou &&
    !act.eventId &&
    !act.createDeal
  )
    return;
  await withMailDb(a.accountId, async (tx) => {
    const [person] = await tx
      .select({
        firstName: contacts.firstName,
        lastName: contacts.lastName,
        stage: contacts.stage,
      })
      .from(contacts)
      .where(
        and(eq(contacts.accountId, a.accountId), eq(contacts.id, a.contactId)),
      );
    if (!person) return;
    const fullName =
      [person.firstName, person.lastName].filter(Boolean).join(" ") ||
      a.email ||
      "Senza nome";
    if (act.stage) await moveForward(tx, a, person.stage as Stage, act.stage);
    if (act.eventId) await register(tx, a, act.eventId);
    if (act.createDeal) await openDeal(tx, a, fullName);
    if (act.task)
      await addTask(tx, a, act.task, person.firstName, fullName, now);
    if (act.automationId) await enterAutomation(tx, a, act.automationId, now);
    if (act.thankYou && a.email) {
      // A service email (choice 7A): only to who just sent the form, also without the consent to promotions.
      const content = act.thankYou as EmailContent;
      await tx
        .insert(emailMessages)
        .values({
          accountId: a.accountId,
          contactId: a.contactId,
          toEmail: a.email,
          kind: "form",
          subject: content.subject,
          body: content,
        });
    }
  });
}

/** Only forward, like the automatic moves: a customer who asks for a quote stays a customer. */
async function moveForward(tx: Tx, a: AfterSubmit, from: Stage, to: Stage) {
  if (to === "other" || STAGE_RANK[to] <= STAGE_RANK[from]) return;
  await tx.execute(
    sql`select public.stage_from_automation(${a.accountId}::uuid, ${a.contactId}::uuid, ${to})`,
  );
}

/** "Iscritto" to an event of the CRM; who is already registered or present stays as they are. */
async function register(tx: Tx, a: AfterSubmit, eventId: string) {
  const [ev] = await tx
    .select({ id: events.id })
    .from(events)
    .where(and(eq(events.accountId, a.accountId), eq(events.id, eventId)));
  if (!ev) return;
  const [current] = await tx
    .select({ status: eventPeople.status })
    .from(eventPeople)
    .where(
      and(
        eq(eventPeople.eventId, ev.id),
        eq(eventPeople.contactId, a.contactId),
      ),
    );
  if (!current)
    await tx
      .insert(eventPeople)
      .values({
        accountId: a.accountId,
        eventId: ev.id,
        contactId: a.contactId,
        status: "registered",
      })
      .onConflictDoNothing();
  else if (current.status === "invited")
    await tx
      .update(eventPeople)
      .set({ status: "registered" })
      .where(
        and(
          eq(eventPeople.eventId, ev.id),
          eq(eventPeople.contactId, a.contactId),
        ),
      );
}

/** A quote request opens a deal in the first stage of the first pipeline, when sales are switched on. */
async function openDeal(tx: Tx, a: AfterSubmit, fullName: string) {
  const [acc] = await tx
    .select({ modules: accounts.modules })
    .from(accounts)
    .where(eq(accounts.id, a.accountId));
  if (!acc?.modules?.sales) return;
  const [stage] = await tx
    .select({ id: salesStages.id, pipelineId: salesStages.pipelineId })
    .from(salesStages)
    .innerJoin(salesPipelines, eq(salesPipelines.id, salesStages.pipelineId))
    .where(
      and(eq(salesStages.accountId, a.accountId), eq(salesStages.kind, "open")),
    )
    .orderBy(asc(salesPipelines.position), asc(salesStages.position))
    .limit(1);
  if (!stage) return;
  await tx.insert(deals).values({
    accountId: a.accountId,
    pipelineId: stage.pipelineId,
    stageId: stage.id,
    title: `${a.formName}: ${fullName}`.slice(0, 160),
    contactId: a.contactId,
  });
}

async function addTask(
  tx: Tx,
  a: AfterSubmit,
  t: NonNullable<FormActions["task"]>,
  firstName: string | null,
  fullName: string,
  now: Date,
) {
  const title = applyMerge(t.title, {
    attivita: "",
    nome: firstName ?? fullName,
  }).slice(0, 200);
  const [row] = await tx
    .insert(tasks)
    .values({
      accountId: a.accountId,
      title,
      dueOn: addDays(romeDay(now), t.inDays),
      assignedUserId: t.assignedUserId,
      contactId: a.contactId,
    })
    .returning({ id: tasks.id });
  if (t.assignedUserId)
    await tx.insert(notifications).values({
      accountId: a.accountId,
      userId: t.assignedUserId,
      title: "Ti è stata assegnata un’attività",
      body: `${title} (modulo “${a.formName}”)`,
      href: `/attivita?apri=${row.id}`,
    });
}

/** An automation that starts by hand (tappa 11): the person enters with the usual rules (email, consent, re-entry). */
async function enterAutomation(
  tx: Tx,
  a: AfterSubmit,
  automationId: string,
  now: Date,
) {
  const [auto] = await tx
    .select()
    .from(automations)
    .where(
      and(
        eq(automations.accountId, a.accountId),
        eq(automations.id, automationId),
        eq(automations.status, "active"),
        sql`${automations.trigger}->>'type' = 'manual'`,
        sql`public.account_writable(${automations.accountId})`,
      ),
    );
  if (!auto) return;
  await enroll(tx, auto as AutomationRow, a.contactId, {
    via: "other",
    context: { formId: a.formId },
    now,
  });
}
