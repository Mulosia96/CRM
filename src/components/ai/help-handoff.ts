/** The conversation of "Chiedi all'aiuto" handed to the support form (kept in the tab only, never saved before sending). */
export const HELP_CHAT_KEY = 'crm:help-chat'
export type HelpChatHandoff = { severity: 'blocking' | 'problem' | 'question'; message: string }
