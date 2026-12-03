-- Geheimnisse liegen in einem nicht per API erreichbaren Schema; nur die Service-Rolle liest sie.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table private.app_secrets (
  name text primary key,
  value text not null,
  created_at timestamptz default now()
);
revoke all on private.app_secrets from public, anon, authenticated;

-- Cron-Geheimnis wird direkt hier erzeugt und verlässt die Datenbank nur im Cron-Aufruf
insert into private.app_secrets (name, value)
values ('cron_secret', encode(extensions.gen_random_bytes(24), 'hex'))
on conflict do nothing;

create function public.app_secret(p_name text) returns text
language sql stable security definer set search_path = '' as $$
  select value from private.app_secrets where name = p_name;
$$;

-- Nur einmal setzen (VAPID-Schlüssel erzeugt die Edge Function beim ersten Aufruf)
create function public.app_secret_init(p_name text, p_value text) returns text
language sql security definer set search_path = '' as $$
  insert into private.app_secrets (name, value) values (p_name, p_value) on conflict (name) do nothing;
  select value from private.app_secrets where name = p_name;
$$;

revoke execute on function public.app_secret(text), public.app_secret_init(text, text) from public, anon, authenticated;
grant execute on function public.app_secret(text), public.app_secret_init(text, text) to service_role;

-- Jede Minute: deadline-cron aufrufen
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

select cron.schedule('mitbring-deadline', '* * * * *', $$
  select net.http_post(
    url := 'https://xnujjhwrvayenqcougve.supabase.co/functions/v1/deadline-cron',
    headers := jsonb_build_object('Content-Type', 'application/json',
                                  'Authorization', 'Bearer ' || public.app_secret('cron_secret')),
    body := '{}'::jsonb,
    timeout_milliseconds := 20000
  );
$$);
