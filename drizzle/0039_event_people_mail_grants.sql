-- The merge of two contacts moves event presence, list subscriptions and emails as crm_mail, inside the user's transaction.
grant select, insert, update on public.event_people to crm_mail;
