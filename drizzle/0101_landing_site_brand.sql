-- The public landing page shows the style of the business (logo, colour, footer): the site role reads only these
-- three columns of its own account, never the sender address or the sending settings.
grant select (account_id, logo_url, primary_color, footer_text) on public.email_settings to crm_site;--> statement-breakpoint
-- The name of the business on its pages.
grant select (id, name, public_slug) on public.accounts to crm_site;
