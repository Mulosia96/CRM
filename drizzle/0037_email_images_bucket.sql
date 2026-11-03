-- Images of the emails (logo, photos): public read, because mail programs download them without signing in.
-- Uploads go through the server with the service key, always under a folder named after the account.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('email-images', 'email-images', true, 2097152, array['image/png', 'image/jpeg', 'image/gif', 'image/webp'])
on conflict (id) do nothing;
