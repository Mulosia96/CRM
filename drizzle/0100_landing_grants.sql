-- Tappa 13: landing pages, visits, forms with chosen fields and actions after a submission.
-- Pages and visits are read by the public page through the site role (one account at a time).
grant select on public.landing_pages to crm_site;--> statement-breakpoint
grant select, insert, update on public.page_visits to crm_site;--> statement-breakpoint
grant select on public.custom_field_defs to crm_site;--> statement-breakpoint
-- Actions after a submission run with the mail role: a "preventivo" form can create a deal.
grant insert on public.deals to crm_mail;--> statement-breakpoint
grant select on public.landing_pages to crm_mail;--> statement-breakpoint
create policy "landing_pages_mail_select" on public.landing_pages as permissive for select to crm_mail using (account_id = (select public.mail_account_id()));--> statement-breakpoint
-- Submissions stopped by the anti-spam checks: only a number on the form.
create or replace function public.form_spam_blocked(p_form uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.forms set spam_blocked = spam_blocked + 1 where id = p_form and account_id = (select public.site_account_id());
$$;--> statement-breakpoint
revoke execute on function public.form_spam_blocked(uuid) from public, anon, authenticated;--> statement-breakpoint
grant execute on function public.form_spam_blocked(uuid) to crm_site;--> statement-breakpoint
-- The name of the business in the links: set once by who may publish, never changed by itself.
create or replace function public.claim_public_slug(p_account uuid, p_slug text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare current text;
begin
  if p_account not in (select public.permitted_account_ids('sites', 'send')) then
    raise exception 'not allowed';
  end if;
  select public_slug into current from public.accounts where id = p_account;
  if current is not null then return current; end if;
  if p_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or length(p_slug) > 40 then raise exception 'bad slug'; end if;
  if exists (select 1 from public.accounts where public_slug = p_slug) then return null; end if;
  update public.accounts set public_slug = p_slug where id = p_account;
  return p_slug;
end;
$$;--> statement-breakpoint
revoke execute on function public.claim_public_slug(uuid, text) from public, anon;--> statement-breakpoint
grant execute on function public.claim_public_slug(uuid, text) to authenticated;--> statement-breakpoint
-- Support access writes are logged (migration 0075).
create trigger landing_pages_support_write after insert or update or delete on public.landing_pages for each row execute function public.log_support_write();--> statement-breakpoint
create trigger page_templates_support_write after insert or update or delete on public.page_templates for each row execute function public.log_support_write();--> statement-breakpoint
create trigger page_visits_support_write after insert or update or delete on public.page_visits for each row execute function public.log_support_write();--> statement-breakpoint
-- Choice 6A: Base at most 3 published pages, Pro without limit.
update public.plans set limits = limits || '{"landingPages": 3}'::jsonb where key = 'base';--> statement-breakpoint
update public.plans set limits = limits || '{"landingPages": null}'::jsonb where key = 'pro';--> statement-breakpoint
-- The area "Sito, moduli e landing page" gets "send" (publish): owners, managers and marketing.
update public.roles set permissions = permissions || '{"sites":["view","edit","send"]}'::jsonb where preset in ('titolare', 'responsabile', 'marketing');--> statement-breakpoint
create or replace function public.create_preset_roles(account uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.roles (account_id, name, preset, permissions) values
    (account, 'Titolare', 'titolare', '{"contacts":["view","edit","delete","export"],"segments":["view","edit","delete","export"],"orders":["view","edit","export"],"sales":["view","edit","delete","export","send"],"products":["view","edit","delete","export"],"tasks":["view","edit","delete"],"loyalty_desk":["view","edit"],"loyalty_rules":["view","edit"],"campaigns":["view","edit","delete","export","send"],"lists":["view","edit","delete","export"],"automations":["view","edit","delete","send"],"reports":["view","edit","delete","export"],"sites":["view","edit","send"],"settings":["view","edit","export"]}'::jsonb),
    (account, 'Responsabile', 'responsabile', '{"contacts":["view","edit","delete","export"],"segments":["view","edit","delete","export"],"orders":["view","edit","export"],"sales":["view","edit","delete","export","send"],"products":["view","edit","delete","export"],"tasks":["view","edit","delete"],"loyalty_desk":["view","edit"],"loyalty_rules":["view","edit"],"campaigns":["view","edit","delete","export","send"],"lists":["view","edit","delete","export"],"automations":["view","edit","delete","send"],"reports":["view","edit","delete","export"],"sites":["view","edit","send"],"settings":["view","edit","export"]}'::jsonb),
    (account, 'Collaboratore', 'collaboratore', '{"contacts":["view","edit"],"segments":["view","edit","delete"],"orders":["view","edit"],"sales":["view","edit","send"],"products":["view","edit"],"tasks":["view","edit"],"loyalty_desk":["view","edit"],"loyalty_rules":["view"],"campaigns":["view","edit","delete","send"],"lists":["view","edit","delete"],"automations":["view","edit"],"reports":["view"],"sites":["view"],"settings":["view"]}'::jsonb),
    (account, 'Cassa / banco', 'cassa', '{"contacts":["view","edit"],"orders":["view","edit"],"loyalty_desk":["view","edit"],"products":["view"],"tasks":["view","edit"]}'::jsonb),
    (account, 'Marketing', 'marketing', '{"sites":["view","edit","send"],"contacts":["view","edit","export"],"segments":["view","edit","delete","export"],"lists":["view","edit","delete","export"],"reports":["view","edit","delete","export"],"campaigns":["view","edit","delete","export","send"],"automations":["view","edit","delete","send"],"products":["view"],"tasks":["view","edit"]}'::jsonb),
    (account, 'Solo lettura', 'sola_lettura', '{"contacts":["view"],"segments":["view"],"orders":["view"],"sales":["view"],"products":["view"],"tasks":["view"],"loyalty_desk":["view"],"loyalty_rules":["view"],"campaigns":["view"],"lists":["view"],"automations":["view"],"reports":["view"],"sites":["view"],"settings":["view"]}'::jsonb)
  on conflict do nothing;
end;
$$;
