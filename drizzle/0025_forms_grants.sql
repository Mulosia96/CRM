-- Forms are read by the public form script and submissions (RLS limits them to the form's account).
grant select on public.forms to crm_site;
--> statement-breakpoint
-- Submissions add the form's tag to the person.
grant select, insert on public.entity_tags to crm_site;
