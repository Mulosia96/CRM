-- Consents are a history: members may only add rows. The one change allowed is moving
-- a consent to another person of the same account (merging duplicates), so UPDATE is
-- limited to the contact_id column. No DELETE grant: rows go away only with the person.
revoke update, delete on public.consents from authenticated, anon;
--> statement-breakpoint
grant update (contact_id) on public.consents to authenticated;
--> statement-breakpoint
revoke update, delete on public.erasure_log from authenticated, anon;
