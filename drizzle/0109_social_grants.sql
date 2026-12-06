-- Social (tappa 16): the worker sends the reminder of a post as crm_mail, one account at a time; the visits of the
-- landing pages that came from a post are counted as crm_site (policies in the schema). Photos and videos in a
-- private bucket, read with short signed links; up to 100 MB for a video (choice 3A).
grant select, update on public.social_posts to crm_mail;--> statement-breakpoint
grant select on public.social_post_media to crm_mail;--> statement-breakpoint
grant select on public.social_posts to crm_site;--> statement-breakpoint
grant select, insert, update on public.social_post_visits to crm_site;--> statement-breakpoint
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('social-media', 'social-media', false, 104857600, array['image/jpeg', 'image/png', 'image/webp', 'video/mp4'])
on conflict (id) do nothing;--> statement-breakpoint
create trigger social_posts_support_write after insert or update or delete on public.social_posts for each row execute function public.log_support_write();--> statement-breakpoint
create trigger social_post_media_support_write after insert or update or delete on public.social_post_media for each row execute function public.log_support_write();--> statement-breakpoint
create trigger social_post_visits_support_write after insert or update or delete on public.social_post_visits for each row execute function public.log_support_write();--> statement-breakpoint
-- Plans (choice 7A): Base 30 posts scheduled a month and 1 GB of files, Pro without limit.
update public.plans set limits = limits || '{"socialPostsMonth": 30, "socialStorageBytes": 1073741824}'::jsonb where key = 'base';--> statement-breakpoint
update public.plans set limits = limits || '{"socialPostsMonth": null, "socialStorageBytes": null}'::jsonb where key = 'pro';--> statement-breakpoint
-- The new area (Task 7): Titolare and Responsabile all; Marketing all but deleting the posts of the others;
-- Collaboratore sees and writes drafts; Solo lettura sees; the till nothing.
update public.roles set permissions = permissions || '{"social":["view","edit","delete","export","send"]}'::jsonb where preset in ('titolare', 'responsabile');--> statement-breakpoint
update public.roles set permissions = permissions || '{"social":["view","edit","export","send"]}'::jsonb where preset = 'marketing';--> statement-breakpoint
update public.roles set permissions = permissions || '{"social":["view","edit"]}'::jsonb where preset = 'collaboratore';--> statement-breakpoint
update public.roles set permissions = permissions || '{"social":["view"]}'::jsonb where preset = 'sola_lettura';--> statement-breakpoint
create or replace function public.create_preset_roles(account uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.roles (account_id, name, preset, permissions) values
    (account, 'Titolare', 'titolare', '{"contacts":["view","edit","delete","export"],"segments":["view","edit","delete","export"],"orders":["view","edit","export"],"sales":["view","edit","delete","export","send"],"products":["view","edit","delete","export"],"tasks":["view","edit","delete"],"loyalty_desk":["view","edit"],"loyalty_rules":["view","edit"],"campaigns":["view","edit","delete","export","send"],"lists":["view","edit","delete","export"],"automations":["view","edit","delete","send"],"reports":["view","edit","delete","export"],"sites":["view","edit","send"],"seo":["view","edit","delete","export"],"social":["view","edit","delete","export","send"],"settings":["view","edit","export"]}'::jsonb),
    (account, 'Responsabile', 'responsabile', '{"contacts":["view","edit","delete","export"],"segments":["view","edit","delete","export"],"orders":["view","edit","export"],"sales":["view","edit","delete","export","send"],"products":["view","edit","delete","export"],"tasks":["view","edit","delete"],"loyalty_desk":["view","edit"],"loyalty_rules":["view","edit"],"campaigns":["view","edit","delete","export","send"],"lists":["view","edit","delete","export"],"automations":["view","edit","delete","send"],"reports":["view","edit","delete","export"],"sites":["view","edit","send"],"seo":["view","edit","delete","export"],"social":["view","edit","delete","export","send"],"settings":["view","edit","export"]}'::jsonb),
    (account, 'Collaboratore', 'collaboratore', '{"contacts":["view","edit"],"segments":["view","edit","delete"],"orders":["view","edit"],"sales":["view","edit","send"],"products":["view","edit"],"tasks":["view","edit"],"loyalty_desk":["view","edit"],"loyalty_rules":["view"],"campaigns":["view","edit","delete","send"],"lists":["view","edit","delete"],"automations":["view","edit"],"reports":["view"],"sites":["view"],"seo":["view"],"social":["view","edit"],"settings":["view"]}'::jsonb),
    (account, 'Cassa / banco', 'cassa', '{"contacts":["view","edit"],"orders":["view","edit"],"loyalty_desk":["view","edit"],"products":["view"],"tasks":["view","edit"]}'::jsonb),
    (account, 'Marketing', 'marketing', '{"sites":["view","edit","send"],"seo":["view","edit","export"],"social":["view","edit","export","send"],"contacts":["view","edit","export"],"segments":["view","edit","delete","export"],"lists":["view","edit","delete","export"],"reports":["view","edit","delete","export"],"campaigns":["view","edit","delete","export","send"],"automations":["view","edit","delete","send"],"products":["view"],"tasks":["view","edit"]}'::jsonb),
    (account, 'Solo lettura', 'sola_lettura', '{"contacts":["view"],"segments":["view"],"orders":["view"],"sales":["view"],"products":["view"],"tasks":["view"],"loyalty_desk":["view"],"loyalty_rules":["view"],"campaigns":["view"],"lists":["view"],"automations":["view"],"reports":["view"],"sites":["view"],"seo":["view"],"social":["view"],"settings":["view"]}'::jsonb)
  on conflict do nothing;
end;
$$;
