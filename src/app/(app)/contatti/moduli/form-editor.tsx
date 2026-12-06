"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ChevronDown, ChevronUp, Copy, Plus, Trash2 } from "lucide-react";
import { EmailEditor } from "@/components/email-editor/email-editor";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import type { FormActions, FormFieldKey, FormItem } from "@/db/schema";
import type { EmailContent } from "@/features/email/blocks";
import { createForm, updateForm } from "@/features/sites/actions";
import { CRM_FIELDS, MAX_FORM_FIELDS } from "@/features/sites/form-fields";
import { STAGE_LABEL, STAGES } from "@/features/stages/stages";

export type EditableForm = {
  id?: string;
  name: string;
  items: FormItem[];
  actions: FormActions;
  requireConsentEmail: boolean;
  consentText: string;
  privacyUrl: string;
  tagId: string;
  listId: string;
  successMessage: string;
  active: boolean;
};

export type FormOptions = {
  tags: { id: string; name: string }[];
  lists: { id: string; name: string }[];
  customFields: { key: string; label: string }[];
  automations: { id: string; name: string }[];
  members: { userId: string; email: string }[];
  events: { id: string; name: string }[];
  sales: boolean;
};

export const EMPTY_FORM: EditableForm = {
  name: "",
  items: [
    { key: "name", label: "Nome e cognome", required: false },
    { key: "email", label: "Email", required: true },
    { key: "message", label: "Messaggio", required: false },
  ],
  actions: {},
  requireConsentEmail: false,
  consentText: "Acconsento a ricevere email con offerte e novità.",
  privacyUrl: "",
  tagId: "",
  listId: "",
  successMessage: "Grazie! Ti ricontatteremo presto.",
  active: true,
};

const THANK_YOU: EmailContent = {
  subject: "Grazie, abbiamo ricevuto la tua richiesta",
  blocks: [
    { id: "ty1", type: "logo" },
    { id: "ty2", type: "heading", text: "Grazie {{nome}}!", align: "left" },
    {
      id: "ty3",
      type: "text",
      html: "<p>Abbiamo ricevuto il tuo messaggio: ti rispondiamo al più presto.</p>",
      align: "left",
    },
    { id: "ty4", type: "footer" },
  ],
};

const selectClass = "h-9 rounded-lg border border-input bg-card px-2 text-sm";

/** The code to paste in the site: the div where the form appears and our script (no key inside). */
export function Snippet({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="space-y-2">
      <code className="block rounded-md bg-muted p-2 text-xs break-all">
        {code}
      </code>
      <Button
        type="button"
        size="sm"
        variant="outline"
        onClick={async () => {
          await navigator.clipboard.writeText(code);
          setCopied(true);
        }}
      >
        <Copy aria-hidden />
        {copied ? "Codice copiato" : "Copia il codice"}
      </Button>
    </div>
  );
}

/**
 * Create or edit a form (tappa 13, Tasks 1 and 2): the fields chosen among those of the CRM and the custom ones,
 * the consents with the privacy notice, and what happens after a submission.
 */
export function FormEditor({
  initial,
  options,
  canManage,
}: {
  initial: EditableForm;
  options: FormOptions;
  canManage: boolean;
}) {
  const router = useRouter();
  const [f, setF] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, startTransition] = useTransition();
  const key = initial.id ?? "nuovo";
  const act = f.actions;
  const setAct = (patch: Partial<FormActions>) =>
    setF({ ...f, actions: { ...f.actions, ...patch } });

  const choices = [
    ...CRM_FIELDS.map((c) => ({ key: c.key, label: c.label, custom: false })),
    ...options.customFields.map((c) => ({
      key: `custom:${c.key}` as FormFieldKey,
      label: c.label,
      custom: true,
    })),
  ].filter((c) => !f.items.some((i) => i.key === c.key));
  const setItem = (i: number, patch: Partial<FormItem>) =>
    setF({
      ...f,
      items: f.items.map((x, j) => (j === i ? { ...x, ...patch } : x)),
    });
  const move = (i: number, to: number) => {
    if (to < 0 || to >= f.items.length) return;
    const next = f.items.slice();
    const [m] = next.splice(i, 1);
    next.splice(to, 0, m);
    setF({ ...f, items: next });
  };

  return (
    <form
      className="space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        setSaved(false);
        startTransition(async () => {
          const input = {
            ...f,
            tagId: f.tagId || null,
            listId: f.listId || null,
            consentText: f.consentText || null,
            privacyUrl: f.privacyUrl || null,
          } as Parameters<typeof createForm>[0];
          const r = initial.id
            ? await updateForm(initial.id, input)
            : await createForm(input);
          if (!r.ok) return setError(r.error);
          setSaved(true);
          if (!initial.id) setF(EMPTY_FORM);
          router.refresh();
        });
      }}
    >
      <fieldset disabled={!canManage || pending} className="min-w-0 space-y-6">
        <div className="space-y-1">
          <Label htmlFor={`${key}-name`}>Nome del modulo</Label>
          <Input
            id={`${key}-name`}
            placeholder="Contatti dal sito"
            value={f.name}
            onChange={(e) => setF({ ...f, name: e.target.value })}
          />
        </div>

        <section className="space-y-3" aria-labelledby={`${key}-fields`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 id={`${key}-fields`} className="font-semibold">
              Campi
            </h3>
            {canManage &&
              f.items.length < MAX_FORM_FIELDS &&
              choices.length > 0 && (
                <DropdownMenu>
                  <DropdownMenuTrigger
                    render={
                      <Button type="button" size="sm" variant="outline" />
                    }
                  >
                    <Plus aria-hidden />
                    Aggiungi campo
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuGroup>
                      <DropdownMenuLabel>Campi del CRM</DropdownMenuLabel>
                      {choices
                        .filter((c) => !c.custom)
                        .map((c) => (
                          <DropdownMenuItem
                            key={c.key}
                            onClick={() =>
                              setF({
                                ...f,
                                items: [
                                  ...f.items,
                                  {
                                    key: c.key,
                                    label: c.label,
                                    required: false,
                                  },
                                ],
                              })
                            }
                          >
                            {c.label}
                          </DropdownMenuItem>
                        ))}
                    </DropdownMenuGroup>
                    {choices.some((c) => c.custom) && (
                      <DropdownMenuGroup>
                        <DropdownMenuLabel>
                          Campi personalizzati
                        </DropdownMenuLabel>
                        {choices
                          .filter((c) => c.custom)
                          .map((c) => (
                            <DropdownMenuItem
                              key={c.key}
                              onClick={() =>
                                setF({
                                  ...f,
                                  items: [
                                    ...f.items,
                                    {
                                      key: c.key,
                                      label: c.label,
                                      required: false,
                                    },
                                  ],
                                })
                              }
                            >
                              {c.label}
                            </DropdownMenuItem>
                          ))}
                      </DropdownMenuGroup>
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
          </div>
          <ol className="space-y-2" aria-label="Campi del modulo">
            {f.items.map((it, i) => (
              <li
                key={it.key}
                className="grid gap-2 rounded-lg border p-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]"
              >
                <div className="space-y-1">
                  <Label htmlFor={`${key}-label-${i}`}>Etichetta</Label>
                  <Input
                    id={`${key}-label-${i}`}
                    value={it.label}
                    onChange={(e) => setItem(i, { label: e.target.value })}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor={`${key}-help-${i}`}>
                    Testo d’aiuto (facoltativo)
                  </Label>
                  <Input
                    id={`${key}-help-${i}`}
                    value={it.help ?? ""}
                    onChange={(e) =>
                      setItem(i, { help: e.target.value || undefined })
                    }
                  />
                </div>
                <div className="flex items-end gap-1">
                  <label className="flex h-9 items-center gap-2 pr-2 text-sm">
                    <Checkbox
                      checked={it.required}
                      onCheckedChange={(v) => setItem(i, { required: v })}
                    />
                    Obbligatorio
                  </label>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Sposta su: ${it.label}`}
                    disabled={i === 0}
                    onClick={() => move(i, i - 1)}
                  >
                    <ChevronUp aria-hidden />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Sposta giù: ${it.label}`}
                    disabled={i === f.items.length - 1}
                    onClick={() => move(i, i + 1)}
                  >
                    <ChevronDown aria-hidden />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Togli il campo: ${it.label}`}
                    onClick={() =>
                      setF({ ...f, items: f.items.filter((_, j) => j !== i) })
                    }
                  >
                    <Trash2 aria-hidden />
                  </Button>
                </div>
              </li>
            ))}
          </ol>
          <p className="text-xs text-muted-foreground">
            Al massimo {MAX_FORM_FIELDS} campi; serve almeno l’email o il
            telefono.
          </p>
        </section>

        <section className="space-y-3" aria-labelledby={`${key}-consents`}>
          <h3 id={`${key}-consents`} className="font-semibold">
            Consensi e privacy
          </h3>
          <div className="space-y-1">
            <Label htmlFor={`${key}-privacy`}>
              Link alla tua informativa privacy (obbligatorio)
            </Label>
            <Input
              id={`${key}-privacy`}
              type="url"
              placeholder="https://www.tuosito.it/privacy"
              value={f.privacyUrl}
              onChange={(e) => setF({ ...f, privacyUrl: e.target.value })}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor={`${key}-consent`}>
              Testo del consenso alle email promozionali (vuoto = nessuna
              casella)
            </Label>
            <Textarea
              id={`${key}-consent`}
              value={f.consentText}
              onChange={(e) => setF({ ...f, consentText: e.target.value })}
            />
            <p className="text-xs text-muted-foreground">
              La casella non è mai già spuntata: la persona sceglie.
            </p>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox
              checked={f.requireConsentEmail}
              onCheckedChange={(v) => setF({ ...f, requireConsentEmail: v })}
            />
            Il consenso è obbligatorio per inviare (per esempio per l’iscrizione
            alla newsletter)
          </label>
        </section>

        <section className="space-y-3" aria-labelledby={`${key}-after`}>
          <h3 id={`${key}-after`} className="font-semibold">
            Dopo l’invio
          </h3>
          <div className="grid gap-3 sm:grid-cols-2">
            {options.lists.length > 0 && (
              <div className="space-y-1">
                <Label htmlFor={`${key}-list`}>Iscrivi alla lista</Label>
                <select
                  id={`${key}-list`}
                  className={selectClass + " w-full"}
                  value={f.listId}
                  onChange={(e) => setF({ ...f, listId: e.target.value })}
                >
                  <option value="">Nessuna</option>
                  {options.lists.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </select>
                {f.listId && (
                  <p className="text-xs text-muted-foreground">
                    Chi dà il consenso riceve un’email per confermare
                    l’iscrizione.
                  </p>
                )}
              </div>
            )}
            <div className="space-y-1">
              <Label htmlFor={`${key}-tag`}>Etichetta da aggiungere</Label>
              <select
                id={`${key}-tag`}
                className={selectClass + " w-full"}
                value={f.tagId}
                onChange={(e) => setF({ ...f, tagId: e.target.value })}
              >
                <option value="">Nessuna</option>
                {options.tags.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor={`${key}-stage`}>
                Porta alla fase (solo in avanti)
              </Label>
              <select
                id={`${key}-stage`}
                className={selectClass + " w-full"}
                value={act.stage ?? ""}
                onChange={(e) =>
                  setAct({
                    stage: (e.target.value ||
                      undefined) as FormActions["stage"],
                  })
                }
              >
                <option value="">Non cambiare</option>
                {STAGES.filter((s) => s !== "other").map((s) => (
                  <option key={s} value={s}>
                    {STAGE_LABEL[s]}
                  </option>
                ))}
              </select>
            </div>
            {options.automations.length > 0 && (
              <div className="space-y-1">
                <Label htmlFor={`${key}-auto`}>Metti in automazione</Label>
                <select
                  id={`${key}-auto`}
                  className={selectClass + " w-full"}
                  value={act.automationId ?? ""}
                  onChange={(e) =>
                    setAct({ automationId: e.target.value || undefined })
                  }
                >
                  <option value="">Nessuna</option>
                  {options.automations.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
                <p className="text-xs text-muted-foreground">
                  Qui ci sono le automazioni che partono a mano; quelle “Ha
                  compilato un modulo” partono da sole.
                </p>
              </div>
            )}
            {options.events.length > 0 && (
              <div className="space-y-1">
                <Label htmlFor={`${key}-event`}>Iscrivi all’evento</Label>
                <select
                  id={`${key}-event`}
                  className={selectClass + " w-full"}
                  value={act.eventId ?? ""}
                  onChange={(e) =>
                    setAct({ eventId: e.target.value || undefined })
                  }
                >
                  <option value="">Nessuno</option>
                  {options.events.map((ev) => (
                    <option key={ev.id} value={ev.id}>
                      {ev.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
          {options.sales && (
            <label className="flex items-center gap-2 text-sm">
              <Checkbox
                checked={!!act.createDeal}
                onCheckedChange={(v) => setAct({ createDeal: v || undefined })}
              />
              Crea una trattativa (per le richieste di preventivo)
            </label>
          )}
          <div className="space-y-2 rounded-lg border p-3">
            <label className="flex items-center gap-2 text-sm font-medium">
              <Checkbox
                checked={!!act.task}
                onCheckedChange={(v) =>
                  setAct({
                    task: v
                      ? {
                          title: "Richiamare {{nome}}",
                          assignedUserId: null,
                          inDays: 1,
                        }
                      : undefined,
                  })
                }
              />
              Crea un’attività per un collega
            </label>
            {act.task && (
              <div className="grid gap-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_6rem]">
                <div className="space-y-1">
                  <Label htmlFor={`${key}-task`}>Titolo</Label>
                  <Input
                    id={`${key}-task`}
                    value={act.task.title}
                    onChange={(e) =>
                      setAct({ task: { ...act.task!, title: e.target.value } })
                    }
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor={`${key}-task-who`}>Per chi</Label>
                  <select
                    id={`${key}-task-who`}
                    className={selectClass + " w-full"}
                    value={act.task.assignedUserId ?? ""}
                    onChange={(e) =>
                      setAct({
                        task: {
                          ...act.task!,
                          assignedUserId: e.target.value || null,
                        },
                      })
                    }
                  >
                    <option value="">Nessuno</option>
                    {options.members.map((m) => (
                      <option key={m.userId} value={m.userId}>
                        {m.email}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <Label htmlFor={`${key}-task-days`}>Entro giorni</Label>
                  <Input
                    id={`${key}-task-days`}
                    type="number"
                    min={0}
                    max={60}
                    value={act.task.inDays}
                    onChange={(e) =>
                      setAct({
                        task: {
                          ...act.task!,
                          inDays: Math.max(
                            0,
                            Math.min(60, Number(e.target.value) || 0),
                          ),
                        },
                      })
                    }
                  />
                </div>
              </div>
            )}
          </div>
          <div className="space-y-2 rounded-lg border p-3">
            <label className="flex items-center gap-2 text-sm font-medium">
              <Checkbox
                checked={!!act.thankYou}
                onCheckedChange={(v) =>
                  setAct({ thankYou: v ? THANK_YOU : undefined })
                }
              />
              Manda un’email di ringraziamento
            </label>
            {act.thankYou && (
              <>
                <p className="text-xs text-muted-foreground">
                  Parte solo a chi ha appena compilato, anche senza consenso
                  alle promozioni: per questo non deve contenere offerte.
                </p>
                <EmailEditor
                  value={act.thankYou as EmailContent}
                  onChange={(v) => setAct({ thankYou: v })}
                  readOnly={!canManage}
                />
              </>
            )}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor={`${key}-success`}>Messaggio dopo l’invio</Label>
              <Input
                id={`${key}-success`}
                value={f.successMessage}
                onChange={(e) => setF({ ...f, successMessage: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor={`${key}-redirect`}>
                Oppure porta a questa pagina (facoltativo)
              </Label>
              <Input
                id={`${key}-redirect`}
                type="url"
                placeholder="https://"
                value={act.redirectUrl ?? ""}
                onChange={(e) =>
                  setAct({ redirectUrl: e.target.value || undefined })
                }
              />
            </div>
          </div>
        </section>

        {initial.id && (
          <label className="flex items-center gap-2 text-sm">
            <Switch
              checked={f.active}
              onCheckedChange={(v) => setF({ ...f, active: v })}
            />
            Modulo attivo
          </label>
        )}
      </fieldset>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {saved && (
        <p role="status" className="text-sm font-medium">
          {initial.id ? "Modulo salvato" : "Modulo creato"}
        </p>
      )}
      {canManage && (
        <Button type="submit" disabled={pending}>
          {initial.id ? "Salva modulo" : "Crea modulo"}
        </Button>
      )}
    </form>
  );
}
