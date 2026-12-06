-- Analisi SEO (tappa 15): the worker does the analyses as crm_mail, one account at a time (policies in the schema).
grant select, update on public.seo_sites to crm_mail;--> statement-breakpoint
grant select, insert, update on public.seo_scans to crm_mail;--> statement-breakpoint
create trigger seo_sites_support_write after insert or update or delete on public.seo_sites for each row execute function public.log_support_write();--> statement-breakpoint
create trigger seo_scans_support_write after insert or update or delete on public.seo_scans for each row execute function public.log_support_write();--> statement-breakpoint
-- Plans (choice 7A): Base 5 sites followed and 30 analyses a month, Pro 50 and 500.
update public.plans set limits = limits || '{"seoSites": 5, "seoScansMonth": 30}'::jsonb where key = 'base';--> statement-breakpoint
update public.plans set limits = limits || '{"seoSites": 50, "seoScansMonth": 500}'::jsonb where key = 'pro';--> statement-breakpoint
-- The new area of permission: Titolare and Responsabile all, Marketing view, edit and export, Collaboratore and
-- Solo lettura view; roles made by hand get nothing (the owner gives it from the roles page).
update public.roles set permissions = permissions || '{"seo":["view","edit","delete","export"]}'::jsonb where preset in ('titolare', 'responsabile');--> statement-breakpoint
update public.roles set permissions = permissions || '{"seo":["view","edit","export"]}'::jsonb where preset = 'marketing';--> statement-breakpoint
update public.roles set permissions = permissions || '{"seo":["view"]}'::jsonb where preset in ('collaboratore', 'sola_lettura');--> statement-breakpoint
create or replace function public.create_preset_roles(account uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.roles (account_id, name, preset, permissions) values
    (account, 'Titolare', 'titolare', '{"contacts":["view","edit","delete","export"],"segments":["view","edit","delete","export"],"orders":["view","edit","export"],"sales":["view","edit","delete","export","send"],"products":["view","edit","delete","export"],"tasks":["view","edit","delete"],"loyalty_desk":["view","edit"],"loyalty_rules":["view","edit"],"campaigns":["view","edit","delete","export","send"],"lists":["view","edit","delete","export"],"automations":["view","edit","delete","send"],"reports":["view","edit","delete","export"],"sites":["view","edit","send"],"seo":["view","edit","delete","export"],"settings":["view","edit","export"]}'::jsonb),
    (account, 'Responsabile', 'responsabile', '{"contacts":["view","edit","delete","export"],"segments":["view","edit","delete","export"],"orders":["view","edit","export"],"sales":["view","edit","delete","export","send"],"products":["view","edit","delete","export"],"tasks":["view","edit","delete"],"loyalty_desk":["view","edit"],"loyalty_rules":["view","edit"],"campaigns":["view","edit","delete","export","send"],"lists":["view","edit","delete","export"],"automations":["view","edit","delete","send"],"reports":["view","edit","delete","export"],"sites":["view","edit","send"],"seo":["view","edit","delete","export"],"settings":["view","edit","export"]}'::jsonb),
    (account, 'Collaboratore', 'collaboratore', '{"contacts":["view","edit"],"segments":["view","edit","delete"],"orders":["view","edit"],"sales":["view","edit","send"],"products":["view","edit"],"tasks":["view","edit"],"loyalty_desk":["view","edit"],"loyalty_rules":["view"],"campaigns":["view","edit","delete","send"],"lists":["view","edit","delete"],"automations":["view","edit"],"reports":["view"],"sites":["view"],"seo":["view"],"settings":["view"]}'::jsonb),
    (account, 'Cassa / banco', 'cassa', '{"contacts":["view","edit"],"orders":["view","edit"],"loyalty_desk":["view","edit"],"products":["view"],"tasks":["view","edit"]}'::jsonb),
    (account, 'Marketing', 'marketing', '{"sites":["view","edit","send"],"seo":["view","edit","export"],"contacts":["view","edit","export"],"segments":["view","edit","delete","export"],"lists":["view","edit","delete","export"],"reports":["view","edit","delete","export"],"campaigns":["view","edit","delete","export","send"],"automations":["view","edit","delete","send"],"products":["view"],"tasks":["view","edit"]}'::jsonb),
    (account, 'Solo lettura', 'sola_lettura', '{"contacts":["view"],"segments":["view"],"orders":["view"],"sales":["view"],"products":["view"],"tasks":["view"],"loyalty_desk":["view"],"loyalty_rules":["view"],"campaigns":["view"],"lists":["view"],"automations":["view"],"reports":["view"],"sites":["view"],"seo":["view"],"settings":["view"]}'::jsonb)
  on conflict do nothing;
end;
$$;
