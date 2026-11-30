-- AI credits of the month in the plans (plan tappa 9, Task 3): none on Base, 300 on Pro.
update public.plans set limits = limits || '{"aiCredits": 0}'::jsonb where key = 'base' and not (limits ? 'aiCredits');
--> statement-breakpoint
update public.plans set limits = limits || '{"aiCredits": 300}'::jsonb where key = 'pro' and not (limits ? 'aiCredits');
--> statement-breakpoint
-- Same rule as every table with account_id (migration 0075): writes of the support go in the register.
create trigger ai_usage_support_write after insert or update or delete on public.ai_usage
for each row execute function public.log_support_write();
