/** Logo, colour and footer of the business, applied to every email (design 2026-11-02 §5.1). */
export type Brand = { senderName: string; logoUrl: string | null; primaryColor: string; footerText: string }

/** Studio's main colour of the light theme: readable on white in every mail program. */
export const DEFAULT_PRIMARY = '#5b45d6'

export function brandFrom(
  settings: { senderName: string | null; logoUrl: string | null; primaryColor: string | null; footerText: string | null } | null,
  accountName: string,
): Brand {
  return {
    senderName: settings?.senderName?.trim() || accountName,
    logoUrl: settings?.logoUrl || null,
    primaryColor: settings?.primaryColor || DEFAULT_PRIMARY,
    footerText: settings?.footerText?.trim() || '',
  }
}
