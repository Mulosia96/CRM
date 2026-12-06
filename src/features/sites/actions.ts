"use server";

import { revalidatePath } from "next/cache";
import type { ActionResult } from "@/lib/action-result";
import { currentServiceCtx } from "@/lib/service-ctx";
import { createFormFor, updateFormFor, type FormInput } from "./forms";
import { createSiteKeyFor, revokeSiteKeyFor } from "./service";

export async function createSiteKey(
  name: string,
): Promise<ActionResult<{ id: string; key: string }>> {
  const r = await createSiteKeyFor(await currentServiceCtx(), name);
  revalidatePath("/impostazioni/siti");
  return r;
}

export async function revokeSiteKey(id: string): Promise<ActionResult<null>> {
  const r = await revokeSiteKeyFor(await currentServiceCtx(), id);
  revalidatePath("/impostazioni/siti");
  return r;
}

export async function createForm(
  input: FormInput,
): Promise<ActionResult<{ id: string }>> {
  const r = await createFormFor(await currentServiceCtx(), input);
  revalidatePath("/contatti/moduli");
  return r;
}

export async function updateForm(
  id: string,
  input: FormInput,
): Promise<ActionResult<null>> {
  const r = await updateFormFor(await currentServiceCtx(), id, input);
  revalidatePath("/contatti/moduli");
  return r;
}
