-- Points ledger is append-only for members: they read and add rows; only contact_id can be
-- changed (merging duplicates). No DELETE: rows go away only with the person.
revoke update, delete on public.loyalty_ledger from authenticated, anon;
--> statement-breakpoint
grant update (contact_id) on public.loyalty_ledger to authenticated;
--> statement-breakpoint
-- Connected sites (RLS limits them to the key's account).
grant select on public.loyalty_programs to crm_site;
--> statement-breakpoint
grant select on public.loyalty_rewards to crm_site;
--> statement-breakpoint
grant select, insert, update on public.loyalty_cards to crm_site;
--> statement-breakpoint
grant select, insert on public.loyalty_ledger to crm_site;
--> statement-breakpoint
grant select, insert on public.consents to crm_site;
--> statement-breakpoint
grant insert on public.timeline_events to crm_site;
