-- The privileges a Supabase project normally gives on its own (default privileges of the public schema), written out.
-- A project with the Data API switched off, or with "expose new tables" off, gives none: every query of the users
-- (role authenticated) then fails with "permission denied". Here they are granted explicitly, then the revokes of the
-- earlier migrations are applied again, so the result is the same as on a standard project.
alter default privileges for role postgres in schema public grant all on tables to anon, authenticated, service_role;
--> statement-breakpoint
alter default privileges for role postgres in schema public grant all on sequences to anon, authenticated, service_role;
--> statement-breakpoint
alter default privileges for role postgres in schema public grant execute on functions to anon, authenticated, service_role;
--> statement-breakpoint
grant usage on schema public to anon, authenticated, service_role;
--> statement-breakpoint
grant all on all tables in schema public to anon, authenticated, service_role;
--> statement-breakpoint
grant all on all sequences in schema public to anon, authenticated, service_role;
--> statement-breakpoint
grant execute on all functions in schema public to anon, authenticated, service_role;
--> statement-breakpoint
-- The revokes of migrations 0000-0075, in the same order.
revoke execute on function public.create_account_with_owner(text) from public, anon;
--> statement-breakpoint
revoke execute on function public.purge_expired() from public, anon, authenticated;
--> statement-breakpoint
revoke update, delete on public.consents from authenticated, anon;
--> statement-breakpoint
revoke update, delete on public.erasure_log from authenticated, anon;
--> statement-breakpoint
revoke update, delete on public.loyalty_ledger from authenticated, anon;
--> statement-breakpoint
revoke execute on function public.create_preset_roles(uuid) from public, anon, authenticated;
--> statement-breakpoint
revoke execute on function public.permitted_account_ids(text, text) from public, anon;
--> statement-breakpoint
revoke all on function public.my_email() from public;
--> statement-breakpoint
revoke all on function public.my_recent_emails(text, interval) from public;
--> statement-breakpoint
revoke insert, update, delete on public.automation_enrollments, public.automation_step_runs, public.automation_signals,
  public.automation_runs_state from authenticated, anon;
--> statement-breakpoint
revoke select on public.automation_signals, public.automation_runs_state from authenticated, anon;
--> statement-breakpoint
revoke insert, delete on public.notifications from authenticated, anon;
--> statement-breakpoint
revoke update on public.notifications from authenticated, anon;
--> statement-breakpoint
revoke execute on function public.automation_signal(uuid, text, uuid, jsonb) from public, anon, authenticated;
--> statement-breakpoint
revoke all on public.automation_segment_seen from anon, authenticated;
--> statement-breakpoint
revoke all on function public.contacts_trash_exits_automations() from public;
--> statement-breakpoint
revoke execute on function public.create_sales_pipeline(uuid) from public, anon, authenticated;
--> statement-breakpoint
revoke all on function public.member_email(uuid, uuid) from public;
--> statement-breakpoint
revoke execute on function public.account_writable(uuid) from public, anon;
--> statement-breakpoint
revoke execute on function public.writable_member_account_ids() from public, anon;
--> statement-breakpoint
revoke execute on function public.support_account_ids() from public, anon;
--> statement-breakpoint
revoke execute on function public.support_enter(uuid) from public, anon;
--> statement-breakpoint
-- Column privileges given back after the revokes above (they are removed together with the table privilege).
grant update (contact_id) on public.consents to authenticated;
--> statement-breakpoint
grant update (contact_id) on public.loyalty_ledger to authenticated;
--> statement-breakpoint
grant update (read_at) on public.notifications to authenticated;
