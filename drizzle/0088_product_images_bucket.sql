-- Photos of the products (plan tappa 10, Task 4): public read, so that the connected sites can show them too.
-- Uploads go through the server with the service key, always under a folder named after the account.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('product-images', 'product-images', true, 2097152, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;
