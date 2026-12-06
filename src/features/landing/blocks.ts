import { z } from "zod";
import { isImageUrl } from "@/features/email/blocks";

// The content of a landing page (tappa 13, Task 3, choice 2A): sections one under the other, each with 1, 2 or 3
// columns of blocks. No 'server-only': the editor uses it too.

const id = z.string().min(1).max(64);
const align = z.enum(["left", "center", "right"]);
const imageUrl = z
  .string()
  .trim()
  .refine(isImageUrl, "L’immagine deve avere un indirizzo https://");
/** Where a button goes: an https page, the form of the page (#modulo), a phone number or an email address. */
export const pageHref = z
  .string()
  .trim()
  .refine(
    (v) =>
      v === "#modulo" ||
      /^https:\/\/\S+$/.test(v) ||
      /^tel:\+?[0-9 ]{5,20}$/.test(v) ||
      /^mailto:\S+@\S+$/.test(v),
    {
      message: "Il collegamento deve iniziare con https://, tel: o mailto:",
    },
  );

const heading = z.object({
  id,
  type: z.literal("heading"),
  text: z.string().min(1).max(300),
  level: z.enum(["1", "2", "3"]),
  align,
});
const text = z.object({
  id,
  type: z.literal("text"),
  html: z.string().max(20_000),
  align,
});
const image = z.object({
  id,
  type: z.literal("image"),
  url: imageUrl.or(z.literal("")),
  alt: z.string().max(300),
  width: z.enum(["full", "half"]),
});
const button = z.object({
  id,
  type: z.literal("button"),
  label: z.string().min(1).max(80),
  href: pageHref,
  align,
});
const video = z.object({
  id,
  type: z.literal("video"),
  url: z
    .string()
    .trim()
    .max(300)
    .refine(
      (v) => v === "" || videoOf(v) !== null,
      "Incolla il link di un video di YouTube o di Vimeo",
    ),
  title: z.string().max(150),
});
const form = z.object({
  id,
  type: z.literal("form"),
  formId: z.uuid().or(z.literal("")),
  button: z.string().min(1).max(60),
});
const countdown = z.object({
  id,
  type: z.literal("countdown"),
  until: z.iso.datetime({ offset: true }),
  label: z.string().max(150),
  ended: z.string().max(150),
});
const reviews = z.object({
  id,
  type: z.literal("reviews"),
  items: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(80),
        text: z.string().trim().min(1).max(600),
        stars: z.number().int().min(1).max(5),
      }),
    )
    .max(12),
});
const spacer = z.object({
  id,
  type: z.literal("spacer"),
  size: z.enum(["s", "m", "l"]),
});
const divider = z.object({ id, type: z.literal("divider") });
const logo = z.object({ id, type: z.literal("logo") });
const footer = z.object({
  id,
  type: z.literal("footer"),
  text: z.string().max(500),
});

export const pageBlockSchema = z.discriminatedUnion("type", [
  heading,
  text,
  image,
  button,
  video,
  form,
  countdown,
  reviews,
  spacer,
  divider,
  logo,
  footer,
]);

export const BACKGROUNDS = ["light", "dark", "brand", "image"] as const;

export const sectionSchema = z.object({
  id,
  background: z.enum(BACKGROUNDS),
  imageUrl: imageUrl.optional(),
  columns: z.array(z.array(pageBlockSchema).max(20)).min(1).max(3),
});

const hex = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, "Il colore va scritto come #RRGGBB");

export const landingContentSchema = z.object({
  sections: z.array(sectionSchema).max(30),
  /** The main colour of this page; empty = the colour of the business. */
  primaryColor: hex.nullable(),
  meta: z.object({
    title: z.string().trim().max(70),
    description: z.string().trim().max(160),
    shareImage: imageUrl.optional(),
    noindex: z.boolean(),
  }),
});

export type PageBlock = z.infer<typeof pageBlockSchema>;
export type PageBlockType = PageBlock["type"];
export type Section = z.infer<typeof sectionSchema>;
export type LandingContent = z.infer<typeof landingContentSchema>;

/** A YouTube or Vimeo link turned into what the page embeds (only after a click). */
export function videoOf(
  url: string,
): { provider: "youtube" | "vimeo"; id: string } | null {
  const yt = url.match(
    /^https:\/\/(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/,
  );
  if (yt) return { provider: "youtube", id: yt[1] };
  const vm = url.match(
    /^https:\/\/(?:www\.|player\.)?vimeo\.com\/(?:video\/)?(\d{6,12})/,
  );
  if (vm) return { provider: "vimeo", id: vm[1] };
  return null;
}

/** The name of a page in the link: "Promo di Natale!" → "promo-di-natale". */
export function slugify(name: string, max = 60): string {
  return (
    name
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, max)
      .replace(/-+$/g, "") || "pagina"
  );
}

/** The forms a page shows (to link them, count their submissions and check them before publishing). */
export function formsOf(content: LandingContent): string[] {
  const out = new Set<string>();
  for (const s of content.sections)
    for (const col of s.columns)
      for (const b of col) if (b.type === "form" && b.formId) out.add(b.formId);
  return [...out];
}

/** An empty page: one light section with a title and a text. */
export function blankContent(name = ""): LandingContent {
  return {
    sections: [
      {
        id: "s1",
        background: "light",
        columns: [
          [
            {
              id: "b1",
              type: "heading",
              text: name || "Il titolo della pagina",
              level: "1",
              align: "center",
            },
            {
              id: "b2",
              type: "text",
              html: "<p>Scrivi qui cosa offri e perché conviene.</p>",
              align: "center",
            },
          ],
        ],
      },
    ],
    primaryColor: null,
    meta: { title: name, description: "", noindex: false },
  };
}
