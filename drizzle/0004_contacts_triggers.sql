create trigger contacts_set_updated_at before update on public.contacts
  for each row execute function public.set_updated_at();
--> statement-breakpoint
create trigger companies_set_updated_at before update on public.companies
  for each row execute function public.set_updated_at();
