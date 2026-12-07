-- Farsi trovare (tappa 17): the worker counts the market studies, prepares the weekly posts and follows the referrals
-- as crm_mail, one account at a time (policies in the schema).
grant select, update on public.market_studies to crm_mail;--> statement-breakpoint
grant select, update on public.growth_settings to crm_mail;--> statement-breakpoint
grant select on public.referral_codes to crm_mail;--> statement-breakpoint
grant select, insert, update on public.referrals to crm_mail;--> statement-breakpoint
grant insert on public.social_posts to crm_mail;--> statement-breakpoint
create trigger market_studies_support_write after insert or update or delete on public.market_studies for each row execute function public.log_support_write();--> statement-breakpoint
create trigger growth_settings_support_write after insert or update or delete on public.growth_settings for each row execute function public.log_support_write();--> statement-breakpoint
create trigger referral_codes_support_write after insert or update or delete on public.referral_codes for each row execute function public.log_support_write();--> statement-breakpoint
create trigger referrals_support_write after insert or update or delete on public.referrals for each row execute function public.log_support_write();
