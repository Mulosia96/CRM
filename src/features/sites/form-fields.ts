import type { FormFieldKey, FormItem } from "@/db/schema";

// The fields a form can ask (tappa 13, Task 1). No 'server-only': the editor, the public page and the script use it.

export type FieldInput =
  | "text"
  | "email"
  | "tel"
  | "date"
  | "number"
  | "textarea"
  | "select"
  | "checkbox";

/** A field as the visitor sees it: what to draw, already resolved (custom fields included). */
export type PublicField = {
  key: FormFieldKey;
  label: string;
  required: boolean;
  help?: string;
  input: FieldInput;
  options?: string[];
  autocomplete?: string;
};

export const CRM_FIELDS: {
  key: FormFieldKey;
  label: string;
  input: FieldInput;
  autocomplete?: string;
}[] = [
  {
    key: "first_name",
    label: "Nome",
    input: "text",
    autocomplete: "given-name",
  },
  {
    key: "last_name",
    label: "Cognome",
    input: "text",
    autocomplete: "family-name",
  },
  { key: "name", label: "Nome e cognome", input: "text", autocomplete: "name" },
  { key: "email", label: "Email", input: "email", autocomplete: "email" },
  { key: "phone", label: "Telefono", input: "tel", autocomplete: "tel" },
  {
    key: "company",
    label: "Azienda",
    input: "text",
    autocomplete: "organization",
  },
  {
    key: "city",
    label: "Città",
    input: "text",
    autocomplete: "address-level2",
  },
  { key: "province", label: "Provincia", input: "text" },
  {
    key: "birth_date",
    label: "Data di nascita",
    input: "date",
    autocomplete: "bday",
  },
  { key: "message", label: "Messaggio", input: "textarea" },
];

export const MAX_FORM_FIELDS = 20;

export type CustomDef = {
  key: string;
  label: string;
  type: "text" | "number" | "date" | "select" | "boolean";
  options: string[];
};

const CUSTOM_INPUT: Record<CustomDef["type"], FieldInput> = {
  text: "text",
  number: "number",
  date: "date",
  select: "select",
  boolean: "checkbox",
};

/** The fields to draw, in order; a custom field deleted from the settings is left out. */
export function publicFields(
  items: FormItem[],
  defs: CustomDef[],
): PublicField[] {
  const out: PublicField[] = [];
  for (const it of items) {
    const base = {
      key: it.key,
      label: it.label,
      required: it.required,
      ...(it.help ? { help: it.help } : {}),
    };
    if (it.key.startsWith("custom:")) {
      const def = defs.find((d) => `custom:${d.key}` === it.key);
      if (!def) continue;
      out.push({
        ...base,
        input: CUSTOM_INPUT[def.type],
        ...(def.type === "select" ? { options: def.options } : {}),
      });
      continue;
    }
    const crm = CRM_FIELDS.find((f) => f.key === it.key);
    if (crm)
      out.push({
        ...base,
        input: crm.input,
        ...(crm.autocomplete ? { autocomplete: crm.autocomplete } : {}),
      });
  }
  return out;
}

/** The fields of today's forms (choice 3A): the same four, with the same labels. */
export function itemsFromOldFields(fields: string[]): FormItem[] {
  const label: Record<string, string> = {
    name: "Nome e cognome",
    email: "Email",
    phone: "Telefono",
    message: "Messaggio",
  };
  return fields
    .filter((f) => f in label)
    .map((f) => ({ key: f as FormFieldKey, label: label[f], required: false }));
}
