import type { Block } from "@/features/email/blocks";
import type { AutomationKind, Reentry } from "@/db/schema";
import type { Step, Trigger } from "./schema";

// Ready-made automations (design 2026-11-02 §6.4): copied into the account and then changed freely.

type TemplateEmail = {
  key: string;
  name: string;
  subject: string;
  preheader?: string;
  heading: string;
  paragraphs: string[];
  button?: string;
};

export type AutomationTemplate = {
  key: string;
  name: string;
  description: string;
  kind: AutomationKind;
  /** What has to be chosen when creating it (a list for the welcome). */
  needs: "list" | null;
  /** Only with the sales part (tappa 7). */
  needsSales?: boolean;
  needsLoyalty?: boolean;
  needsOrders?: boolean;
  trigger: Trigger | ((p: { listId: string }) => Trigger);
  reentry: Reentry;
  reentryDays?: number;
  emails: TemplateEmail[];
  /** Steps with emailId = the key of one of the emails above. */
  steps: Step[];
};

const esc = (v: string) =>
  v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function templateBlocks(e: TemplateEmail): Block[] {
  return [
    { id: "logo", type: "logo" },
    { id: "heading", type: "heading", text: e.heading, align: "left" },
    {
      id: "text",
      type: "text",
      html: e.paragraphs.map((p) => `<p>${esc(p)}</p>`).join(""),
      align: "left",
    },
    ...(e.button
      ? [
          {
            id: "button",
            type: "button" as const,
            label: e.button,
            href: "{{sito}}",
            align: "left" as const,
          },
        ]
      : []),
    { id: "footer", type: "footer" },
  ];
}

export const AUTOMATION_TEMPLATES: AutomationTemplate[] = [
  {
    key: "benvenuto",
    name: "Benvenuto in tre email",
    description:
      "Chi si iscrive alla lista riceve un benvenuto subito, un consiglio dopo 3 giorni e un’offerta dopo 10.",
    kind: "sequence",
    needs: "list",
    trigger: ({ listId }) => ({ type: "list_joined", listId }),
    reentry: "never",
    emails: [
      {
        key: "e1",
        name: "Benvenuto",
        subject: "Benvenuto da {{attivita}}",
        heading: "Ciao {{nome|e benvenuto}}!",
        paragraphs: [
          "Grazie per esserti iscritto. Da oggi sarai tra i primi a sapere le novità di {{attivita}}.",
          "Ti scriveremo poco e solo quando abbiamo qualcosa di utile.",
        ],
        button: "Scopri chi siamo",
      },
      {
        key: "e2",
        name: "Un consiglio",
        subject: "Un consiglio per te, {{nome|cliente}}",
        heading: "Lo sapevi?",
        paragraphs: [
          "Ecco una cosa che i nostri clienti apprezzano di più. Scrivila qui con parole tue.",
          "Se hai domande, rispondi pure a questa email.",
        ],
      },
      {
        key: "e3",
        name: "L’offerta",
        subject: "Un regalo di benvenuto da {{attivita}}",
        heading: "Un piccolo regalo per te",
        paragraphs: [
          "Per ringraziarti di essere con noi, ecco un’offerta riservata ai nuovi iscritti. Descrivila qui.",
        ],
        button: "Approfittane",
      },
    ],
    steps: [
      { id: "mail1", type: "email", emailId: "e1" },
      { id: "wait1", type: "wait", days: 3 },
      { id: "mail2", type: "email", emailId: "e2" },
      { id: "wait2", type: "wait", days: 7 },
      { id: "mail3", type: "email", emailId: "e3" },
    ],
  },
  {
    key: "compleanno",
    name: "Auguri di compleanno con il regalo",
    description:
      "Il giorno del compleanno la persona riceve gli auguri e il suo regalo. Ogni anno.",
    kind: "trigger",
    needs: null,
    trigger: { type: "birthday", daysBefore: 0 },
    reentry: "yearly",
    emails: [
      {
        key: "e1",
        name: "Auguri",
        subject: "Buon compleanno, {{nome|cliente}}!",
        heading: "Tanti auguri {{nome}}!",
        paragraphs: [
          "Oggi è il tuo giorno e {{attivita}} vuole festeggiarlo con te.",
          "Passa a trovarci: c’è un regalo che ti aspetta.",
        ],
        button: "Vieni a trovarci",
      },
    ],
    steps: [{ id: "mail1", type: "email", emailId: "e1" }],
  },
  {
    key: "premio",
    name: "Premio sbloccato",
    description:
      "Quando una persona ha abbastanza punti per un premio, glielo diciamo.",
    kind: "trigger",
    needs: null,
    needsLoyalty: true,
    trigger: { type: "reward_unlocked", rewardId: null },
    reentry: "every",
    reentryDays: 1,
    emails: [
      {
        key: "e1",
        name: "Premio sbloccato",
        subject: "Hai sbloccato un premio!",
        heading: "Complimenti {{nome|}}!",
        paragraphs: [
          "Con i tuoi {{punti}} punti puoi ritirare: {{premio}}.",
          "Chiedilo alla prossima visita da {{attivita}}.",
        ],
      },
    ],
    steps: [{ id: "mail1", type: "email", emailId: "e1" }],
  },
  {
    key: "livello",
    name: "Salita di livello",
    description:
      "Quando una persona sale di livello nella fedeltà, la ringraziamo.",
    kind: "trigger",
    needs: null,
    needsLoyalty: true,
    trigger: { type: "level_up", level: null },
    reentry: "every",
    reentryDays: 1,
    emails: [
      {
        key: "e1",
        name: "Nuovo livello",
        subject: "Sei salito di livello!",
        heading: "Benvenuto nel livello {{livello}}",
        paragraphs: [
          "Grazie per la fiducia che dai a {{attivita}}.",
          "Da oggi sei un cliente {{livello}}: ti aspettano attenzioni speciali.",
        ],
      },
    ],
    steps: [{ id: "mail1", type: "email", emailId: "e1" }],
  },
  {
    key: "ci-manchi",
    name: "“Ci manchi” dopo 60 giorni",
    description:
      "Chi non compra da 60 giorni riceve un invito a tornare. Se non clicca, avvisiamo un collega.",
    kind: "trigger",
    needs: null,
    needsOrders: true,
    trigger: { type: "no_order_for", days: 60 },
    reentry: "every",
    reentryDays: 60,
    emails: [
      {
        key: "e1",
        name: "Ci manchi",
        subject: "{{nome|Ciao}}, ci manchi!",
        heading: "È passato un po’ di tempo",
        paragraphs: [
          "Da {{attivita}} ci chiediamo come stai.",
          "Torna a trovarci: abbiamo qualche novità che potrebbe piacerti.",
        ],
        button: "Guarda le novità",
      },
    ],
    steps: [
      { id: "mail1", type: "email", emailId: "e1" },
      { id: "wait1", type: "wait", days: 7 },
      {
        id: "if1",
        type: "branch",
        condition: {
          match: "all",
          conditions: [
            { field: "email.clicked_previous", op: "eq", value: true },
          ],
        },
        yes: [{ id: "end1", type: "end" }],
        no: [
          {
            id: "notify1",
            type: "notify",
            to: { role: "owner" },
            message:
              "Chiama {{nome|questo cliente}}: non compra da 60 giorni e non ha aperto l’invito.",
          },
        ],
      },
    ],
  },
  {
    key: "primo-ordine",
    name: "Grazie dopo il primo ordine",
    description: "Il giorno dopo il primo acquisto, un ringraziamento.",
    kind: "trigger",
    needs: null,
    needsOrders: true,
    trigger: { type: "first_order" },
    reentry: "never",
    emails: [
      {
        key: "e1",
        name: "Grazie",
        subject: "Grazie da {{attivita}}",
        heading: "Grazie {{nome|}}!",
        paragraphs: [
          "Siamo felici che tu ci abbia scelto.",
          "Se qualcosa non va, rispondi a questa email: ti risponde una persona.",
        ],
      },
    ],
    steps: [
      { id: "wait1", type: "wait", days: 1 },
      { id: "mail1", type: "email", emailId: "e1" },
    ],
  },
  {
    key: "preventivo",
    name: "Promemoria per un preventivo senza risposta",
    description:
      "Dopo 7 giorni senza risposta a un preventivo, un promemoria gentile e un avviso a te.",
    kind: "trigger",
    needs: null,
    needsSales: true,
    trigger: { type: "quote_no_reply", days: 7 },
    reentry: "every",
    reentryDays: 7,
    emails: [
      {
        key: "e1",
        name: "Promemoria",
        subject: "Hai avuto modo di vedere il preventivo?",
        heading: "Un piccolo promemoria",
        paragraphs: [
          "Ti abbiamo mandato un preventivo qualche giorno fa. Se hai domande o vuoi cambiare qualcosa, rispondi pure.",
        ],
      },
    ],
    steps: [
      { id: "mail1", type: "email", emailId: "e1" },
      {
        id: "notify1",
        type: "notify",
        to: { role: "owner" },
        message:
          "Il preventivo per {{nome|questo cliente}} è senza risposta da 7 giorni.",
      },
    ],
  },
];

/** Templates that make sense for the account (the sales one waits for the sales part). */
export function templatesForModules(
  modules: { loyalty: boolean; orders: boolean; sales: boolean },
  salesBuilt: boolean,
): AutomationTemplate[] {
  return AUTOMATION_TEMPLATES.filter(
    (t) =>
      (!t.needsSales || (salesBuilt && modules.sales)) &&
      (!t.needsLoyalty || modules.loyalty) &&
      (!t.needsOrders || modules.orders),
  );
}

/** The steps with the template's email keys replaced by the ids of the emails created in the account. */
export function withEmailIds(
  steps: Step[],
  ids: Record<string, string>,
): Step[] {
  return steps.map((s) =>
    s.type === "email"
      ? { ...s, emailId: ids[s.emailId] ?? s.emailId }
      : s.type === "branch"
        ? { ...s, yes: withEmailIds(s.yes, ids), no: withEmailIds(s.no, ids) }
        : s,
  );
}

export function templateTrigger(
  t: AutomationTemplate,
  p: { listId?: string },
): Trigger {
  return typeof t.trigger === "function"
    ? t.trigger({ listId: p.listId ?? "" })
    : t.trigger;
}
