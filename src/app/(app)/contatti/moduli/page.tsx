import { guard } from "@/lib/guard";
import { headers } from "next/headers";
import { withUserDb } from "@/db/client";
import { can } from "@/features/members/permissions";
import { listForms } from "@/features/sites/forms";
import { listCustomFields } from "@/features/custom-fields/service";
import { listEvents } from "@/features/events/service";
import { listMembers } from "@/features/members/service";
import { manualAutomations } from "@/features/automations/manual";
import { listTags } from "@/features/tags/service";
import { listMailingLists } from "@/features/mailing-lists/service";
import { getAppContext } from "@/lib/context";
import {
  EMPTY_FORM,
  FormEditor,
  Snippet,
  type FormOptions,
} from "./form-editor";
import { PageHeader } from "@/components/layout/page-header";
import { SeeNumbers } from "@/components/reports/see-numbers";

export const metadata = { title: "Moduli per il sito" };

async function crmOrigin(): Promise<string> {
  if (process.env.NEXT_PUBLIC_SITE_URL)
    return process.env.NEXT_PUBLIC_SITE_URL.replace(/\/$/, "");
  const h = await headers();
  return `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`;
}

export default async function FormsPage() {
  const ctx = await getAppContext();
  guard(ctx, "sites");
  const canManage = can(ctx.role, "sites", "edit");
  const svc = { userId: ctx.userId, accountId: ctx.account.id, role: ctx.role };
  const { forms, tags, lists, custom, events } = await withUserDb(
    ctx.userId,
    async (tx) => ({
      forms: await listForms(tx, ctx.account.id),
      tags: await listTags(tx, ctx.account.id),
      lists: ctx.account.modules.campaigns
        ? await listMailingLists(tx, ctx.account.id)
        : [],
      custom: await listCustomFields(tx, ctx.account.id, "contact"),
      events: ctx.account.modules.events
        ? (await listEvents(tx, ctx.account.id)).next
        : [],
    }),
  );
  const [members, autos] = canManage
    ? await Promise.all([
        listMembers(svc),
        ctx.account.modules.campaigns && can(ctx.role, "automations", "view")
          ? manualAutomations(svc)
          : [],
      ])
    : [[], []];
  const origin = await crmOrigin();
  const options: FormOptions = {
    tags: tags.map((t) => ({ id: t.id, name: t.name })),
    lists: lists.map((l) => ({ id: l.id, name: l.name })),
    customFields: custom.map((c) => ({ key: c.key, label: c.label })),
    automations: autos,
    members: members.map((m) => ({ userId: m.userId, email: m.email })),
    events: events.map((e) => ({ id: e.id, name: e.name })),
    sales: !!ctx.account.modules.sales,
  };

  return (
    <div className="mx-auto max-w-3xl space-y-8 p-4 md:p-6">
      <PageHeader
        back={{ href: "/contatti", label: "Contatti" }}
        title={<>Moduli per il sito</>}
        description={
          <>
            Un modulo di contatto da incollare in qualsiasi sito: chi lo compila
            arriva tra i contatti, con l’etichetta che scegli e il consenso
            registrato.
          </>
        }
      />

      {forms.map((f) => (
        <section key={f.id} className="space-y-4 rounded-lg border p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold">
              {f.name}
              {!f.active && (
                <span className="ml-2 text-sm font-normal text-muted-foreground">
                  (disattivato)
                </span>
              )}
            </h2>
            {can(ctx.role, "reports", "view") && (
              <SeeNumbers
                template="liste"
                param="modulo"
                value={f.name}
                size="sm"
              />
            )}
          </div>
          {f.spamBlocked > 0 && (
            <p className="text-sm text-muted-foreground">
              {f.spamBlocked === 1
                ? "Un invio fermato dall’anti-spam"
                : `${f.spamBlocked.toLocaleString("it-IT")} invii fermati dall’anti-spam`}
              : non hanno creato persone.
            </p>
          )}
          <Snippet
            code={`<div data-crm-form="${f.id}"></div><script src="${origin}/f/${f.id}" async></script>`}
          />
          <details>
            <summary className="cursor-pointer text-sm font-medium">
              {canManage ? "Modifica" : "Impostazioni del modulo"}
            </summary>
            <div className="pt-4">
              <FormEditor
                initial={{
                  ...f,
                  consentText: f.consentText ?? "",
                  privacyUrl: f.privacyUrl ?? "",
                  tagId: f.tagId ?? "",
                  listId: f.listId ?? "",
                }}
                options={options}
                canManage={canManage}
              />
            </div>
          </details>
        </section>
      ))}

      {canManage && (
        <section className="space-y-4 rounded-lg border p-4">
          <h2 className="text-lg font-semibold">Nuovo modulo</h2>
          <FormEditor initial={EMPTY_FORM} options={options} canManage />
        </section>
      )}
      {!canManage && forms.length === 0 && (
        <p className="text-sm text-muted-foreground">
          Nessun modulo: solo il titolare può crearne uno.
        </p>
      )}
    </div>
  );
}
