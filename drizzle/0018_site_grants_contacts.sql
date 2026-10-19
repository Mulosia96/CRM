-- Table privileges for requests of connected sites (RLS still limits them to the key's account).
grant select, insert, update on public.contacts to crm_site;
