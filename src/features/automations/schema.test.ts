import { describe, expect, test } from "vitest";
import { PRESETS } from "@/features/members/permissions";
import type { RoleGrant } from "@/features/members/permissions";
import {
  flatten,
  nextStepAfter,
  resumeAfterDeleted,
  segmentPart,
  validateAutomation,
  type Step,
  type ValidationCtx,
} from "./schema";
import {
  AUTOMATION_TEMPLATES,
  templateTrigger,
  withEmailIds,
} from "./templates";
import { describeStep, describeTrigger } from "./describe";

const U = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const owner: RoleGrant = {
  roleId: null,
  name: "Titolare",
  preset: "titolare",
  owner: true,
  permissions: PRESETS.titolare.permissions,
};
const marketingNoContacts: RoleGrant = {
  roleId: null,
  name: "Solo campagne",
  preset: null,
  owner: false,
  permissions: { automations: ["view", "edit", "send"], lists: ["view"] },
};

function ctx(over: Partial<ValidationCtx> = {}): ValidationCtx {
  return {
    modules: {
      loyalty: true,
      orders: true,
      sales: false,
      campaigns: true,
      events: true,
    },
    role: owner,
    emails: new Set([U(1), U(2), U(3)]),
    lists: new Set([U(10)]),
    segments: new Set([U(20)]),
    tags: new Set([U(30)]),
    forms: new Set(),
    rewards: new Set(),
    campaigns: new Set(),
    dateFields: new Set(["scadenza"]),
    ...over,
  };
}

const welcome: Step[] = [
  { id: "a", type: "email", emailId: U(1) },
  { id: "b", type: "wait", days: 3 },
  {
    id: "c",
    type: "branch",
    condition: {
      match: "all",
      conditions: [{ field: "email.clicked_previous", op: "eq", value: true }],
    },
    yes: [
      { id: "d", type: "tag", action: "add", tagId: U(30) },
      { id: "e", type: "email", emailId: U(2) },
    ],
    no: [{ id: "f", type: "email", emailId: U(3) }],
  },
  { id: "g", type: "end" },
];

describe("validateAutomation", () => {
  test("a valid sequence passes", () => {
    const r = validateAutomation(
      {
        kind: "sequence",
        trigger: { type: "list_joined", listId: U(10) },
        steps: welcome,
      },
      ctx(),
    );
    expect(r.ok).toBe(true);
  });

  test("each problem says which step", () => {
    const many: Step[] = Array.from({ length: 31 }, (_, i) => ({
      id: `s${i}`,
      type: "wait",
      days: 1,
    }));
    const errs = (steps: Step[], c = ctx()) => {
      const r = validateAutomation(
        { kind: "trigger", trigger: { type: "first_order" }, steps },
        c,
      );
      return r.ok ? [] : r.errors;
    };
    expect(errs(many).map((e) => e.message)).toContain("Al massimo 30 passi");
    expect(errs([{ id: "w", type: "wait", hours: 0 }])).toEqual([
      { stepId: "w", message: "Un’attesa dura almeno un’ora" },
    ]);
    expect(errs([{ id: "m", type: "email", emailId: U(99) }])).toEqual([
      { stepId: "m", message: "L’email non esiste" },
    ]);
    expect(
      errs([{ id: "l", type: "list", action: "subscribe", listId: U(11) }]),
    ).toEqual([{ stepId: "l", message: "La lista non esiste" }]);
    const deep: Step[] = [
      {
        id: "x",
        type: "branch",
        condition: {
          match: "all",
          conditions: [{ field: "first_name", op: "is_not_empty" }],
        },
        yes: [
          {
            id: "y",
            type: "branch",
            condition: {
              match: "all",
              conditions: [{ field: "first_name", op: "is_not_empty" }],
            },
            yes: [
              {
                id: "z",
                type: "branch",
                condition: {
                  match: "all",
                  conditions: [{ field: "first_name", op: "is_not_empty" }],
                },
                yes: [],
                no: [],
              },
            ],
            no: [],
          },
        ],
        no: [],
      },
    ];
    expect(errs(deep).map((e) => e.message)).toContain(
      "Al massimo due “se… allora…” uno dentro l’altro",
    );
  });

  test("a role cannot make an automation do what it could not do itself", () => {
    const r = validateAutomation(
      {
        kind: "sequence",
        trigger: { type: "list_joined", listId: U(10) },
        steps: welcome,
      },
      ctx({ role: marketingNoContacts }),
    );
    expect(r.ok).toBe(false);
    if (!r.ok)
      expect(r.errors).toContainEqual({
        stepId: "d",
        message: "Non puoi aggiungere etichette",
      });
  });

  test("the sales starts wait for the sales part", () => {
    const r = validateAutomation(
      {
        kind: "trigger",
        trigger: { type: "quote_no_reply", days: 7 },
        steps: [{ id: "e", type: "end" }],
      },
      ctx(),
    );
    expect(r.ok).toBe(false);
  });

  test("a sequence starts from a list, a segment or a form; a newsletter goes to an audience", () => {
    expect(
      validateAutomation(
        { kind: "sequence", trigger: { type: "first_order" }, steps: welcome },
        ctx(),
      ).ok,
    ).toBe(false);
    expect(
      validateAutomation(
        {
          kind: "newsletter",
          trigger: { type: "audience", lists: [U(10)], segments: [] },
          steps: [],
        },
        ctx(),
      ).ok,
    ).toBe(true);
    expect(
      validateAutomation(
        {
          kind: "newsletter",
          trigger: { type: "audience", lists: [], segments: [] },
          steps: [],
        },
        ctx(),
      ).ok,
    ).toBe(false);
  });

  test("loyalty starts need loyalty on", () => {
    const off = ctx({
      modules: {
        loyalty: false,
        orders: true,
        sales: false,
        campaigns: true,
        events: true,
      },
    });
    expect(
      validateAutomation(
        {
          kind: "trigger",
          trigger: { type: "reward_unlocked" },
          steps: [{ id: "e", type: "end" }],
        },
        off,
      ).ok,
    ).toBe(false);
  });
});

describe("moving through the steps", () => {
  test("nextStepAfter walks into the branches and out of them", () => {
    expect(nextStepAfter(welcome, "a")).toBe("b");
    expect(nextStepAfter(welcome, "c", "yes")).toBe("d");
    expect(nextStepAfter(welcome, "c", "no")).toBe("f");
    expect(nextStepAfter(welcome, "e")).toBe("g");
    expect(nextStepAfter(welcome, "f")).toBe("g");
    expect(nextStepAfter(welcome, "g")).toBeNull();
    expect(flatten(welcome).map((s) => s.id)).toEqual([
      "a",
      "b",
      "c",
      "d",
      "e",
      "f",
      "g",
    ]);
  });

  test("an empty side of a branch goes on after the branch", () => {
    const s: Step[] = [
      {
        id: "c",
        type: "branch",
        condition: { match: "all", conditions: [] },
        yes: [],
        no: [],
      },
      { id: "z", type: "end" },
    ];
    expect(nextStepAfter(s, "c", "yes")).toBe("z");
  });

  test("a deleted step sends who waited on it to the next one that still exists", () => {
    const now = welcome.filter((s) => s.id !== "b");
    expect(resumeAfterDeleted(welcome, now, "b")).toBe("c");
  });

  test("segmentPart leaves out the email conditions", () => {
    expect(
      segmentPart({
        match: "all",
        conditions: [
          { field: "email.clicked_previous", op: "eq", value: true },
        ],
      }),
    ).toBeNull();
    expect(
      segmentPart({
        match: "any",
        conditions: [
          { field: "email.opened_previous", op: "eq", value: true },
          { field: "loyalty.level", op: "eq", value: "vip" },
        ],
      }),
    ).toEqual({
      match: "any",
      conditions: [{ field: "loyalty.level", op: "eq", value: "vip" }],
    });
  });
});

describe("ready-made automations", () => {
  test("there are the seven of the design", () => {
    expect(AUTOMATION_TEMPLATES.map((t) => t.key)).toEqual([
      "benvenuto",
      "compleanno",
      "premio",
      "livello",
      "ci-manchi",
      "primo-ordine",
      "preventivo",
    ]);
  });

  for (const t of AUTOMATION_TEMPLATES.filter((t) => !t.needsSales)) {
    test(`${t.key} is valid for the owner`, () => {
      const ids = Object.fromEntries(
        t.emails.map((e, i) => [e.key, U(100 + i)]),
      );
      const r = validateAutomation(
        {
          kind: t.kind,
          trigger: templateTrigger(t, { listId: U(10) }),
          steps: withEmailIds(t.steps, ids),
        },
        ctx({ emails: new Set(Object.values(ids)) }),
      );
      expect(r.ok ? [] : r.errors).toEqual([]);
    });
  }
});

describe("in words", () => {
  test("starts", () => {
    expect(describeTrigger({ type: "birthday", daysBefore: 3 })).toBe(
      "Per il compleanno, 3 giorni prima",
    );
    expect(describeTrigger({ type: "birthday", daysBefore: 0 })).toBe(
      "Per il compleanno, il giorno stesso",
    );
    expect(
      describeTrigger(
        { type: "list_joined", listId: U(10) },
        { lists: { [U(10)]: "Newsletter" } },
      ),
    ).toBe("Quando una persona si iscrive alla lista “Newsletter”");
    expect(describeTrigger({ type: "no_order_for", days: 60 })).toBe(
      "Quando una persona non compra da 60 giorni",
    );
    expect(describeTrigger({ type: "level_up", level: "vip" })).toMatch(
      /^Quando una persona sale al livello /,
    );
  });

  test("steps", () => {
    expect(describeStep({ id: "w", type: "wait", days: 3 })).toBe(
      "Aspetta 3 giorni",
    );
    expect(describeStep({ id: "w", type: "wait", days: 1, hours: 2 })).toBe(
      "Aspetta 1 giorno e 2 ore",
    );
    expect(
      describeStep({ id: "w", type: "wait", until: "10:00", weekday: 1 }),
    ).toBe("Aspetta fino a lunedì alle 10:00");
    expect(
      describeStep({
        id: "n",
        type: "notify",
        to: { role: "owner" },
        message: "Chiama Mario",
      }),
    ).toBe("Avvisa il titolare: “Chiama Mario”");
  });
});
