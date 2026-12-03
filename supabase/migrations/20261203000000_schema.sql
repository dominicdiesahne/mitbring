-- Mitbring: Schema, Zugriffsregeln (RLS) und Funktionen
-- Beträge immer in ganzen Cent (int).

create extension if not exists pgcrypto with schema extensions;

-- ───────────── Tabellen ─────────────

create table profiles (
  id uuid primary key references auth.users on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 60),
  push_subscription jsonb,
  created_at timestamptz default now()
);

create table payout_details (
  user_id uuid primary key references profiles on delete cascade,
  iban text not null check (iban ~ '^[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}$'),
  account_holder text not null check (char_length(account_holder) between 1 and 70),
  updated_at timestamptz default now()
);

create table groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 60),
  invite_token text unique not null default encode(extensions.gen_random_bytes(12), 'hex'),
  created_by uuid references profiles on delete set null,
  created_at timestamptz default now()
);

create table group_members (
  group_id uuid references groups on delete cascade,
  user_id uuid references profiles on delete cascade,
  role text not null default 'member' check (role in ('admin','member')),
  primary key (group_id, user_id)
);

create type run_status as enum ('open','shopping','settling','done','cancelled');
create type payment_mode as enum ('prepay','postpay','both');

create table shopping_runs (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references groups on delete cascade,
  shopper_id uuid not null references profiles on delete cascade,
  store text not null check (char_length(store) between 1 and 80),
  shop_at timestamptz not null,
  order_deadline timestamptz not null,
  payment_mode payment_mode not null default 'both',
  max_items_per_person int check (max_items_per_person is null or max_items_per_person > 0),
  note text check (note is null or char_length(note) <= 500),
  status run_status not null default 'open',
  receipt_path text,
  receipt_total_cents int check (receipt_total_cents is null or receipt_total_cents >= 0),
  reminder_sent boolean not null default false,
  created_at timestamptz default now(),
  check (order_deadline <= shop_at)
);
create index on shopping_runs (group_id, status);
create index on shopping_runs (status, order_deadline);

create type prepaid_status as enum ('none','sent','confirmed');

create table orders (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references shopping_runs on delete cascade,
  user_id uuid not null references profiles on delete cascade,
  estimate_cents int not null default 0 check (estimate_cents >= 0),
  prepaid_cents int not null default 0 check (prepaid_cents >= 0),
  prepaid_status prepaid_status not null default 'none',
  final_cents int check (final_cents is null or final_cents >= 0),
  settled boolean not null default false,   -- Besteller: "Ware erhalten, Differenz beglichen"
  received boolean not null default false,  -- Shopper: "Geld erhalten"
  unique (run_id, user_id)
);

create type item_status as enum ('open','bought','unavailable','substituted');
create type substitute_rule as enum ('similar','skip','ask');

create table order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references orders on delete cascade,
  text text not null check (char_length(text) between 1 and 120),
  quantity int not null default 1 check (quantity > 0 and quantity <= 99),
  note text check (note is null or char_length(note) <= 200),
  substitute substitute_rule not null default 'similar',
  category text,
  status item_status not null default 'open',
  created_at timestamptz default now()
);
create index on order_items (order_id);

-- ───────────── Hilfsfunktionen (security definer, umgehen RLS-Rekursion) ─────────────

create function is_member(p_group uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from group_members where group_id = p_group and user_id = auth.uid());
$$;

create function is_admin(p_group uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from group_members where group_id = p_group and user_id = auth.uid() and role = 'admin');
$$;

create function shares_group(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from group_members a join group_members b on a.group_id = b.group_id
    where a.user_id = auth.uid() and b.user_id = p_user);
$$;

create function is_run_shopper(p_run uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from shopping_runs where id = p_run and shopper_id = auth.uid());
$$;

create function is_run_member(p_run uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from shopping_runs r join group_members gm on gm.group_id = r.group_id
                 where r.id = p_run and gm.user_id = auth.uid());
$$;

create function order_run(p_order uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select run_id from orders where id = p_order;
$$;

create function order_owner(p_order uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select user_id from orders where id = p_order;
$$;

-- Bestellungen sind nur offen, solange die Runde 'open' ist und die Frist nicht abgelaufen ist.
create function run_accepts_orders(p_run uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from shopping_runs where id = p_run and status = 'open' and order_deadline > now());
$$;

-- ───────────── RLS ─────────────

alter table profiles enable row level security;
alter table payout_details enable row level security;
alter table groups enable row level security;
alter table group_members enable row level security;
alter table shopping_runs enable row level security;
alter table orders enable row level security;
alter table order_items enable row level security;

-- profiles: lesen eigene + Leute aus gemeinsamen Gruppen; schreiben nur selbst
create policy profiles_select on profiles for select using (id = auth.uid() or shares_group(id));
create policy profiles_insert on profiles for insert with check (id = auth.uid());
create policy profiles_update on profiles for update using (id = auth.uid()) with check (id = auth.uid());

-- push_subscription anderer nicht auslesbar: nur einzelne Spalten freigeben
-- (der Client fragt deshalb nie select('*') auf profiles ab)
revoke select on profiles from anon, authenticated;
grant select (id, display_name, created_at) on profiles to authenticated;

-- payout_details: nur selbst
create policy payout_all on payout_details for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- groups
create policy groups_select on groups for select using (is_member(id));
create policy groups_insert on groups for insert with check (created_by = auth.uid());
create policy groups_update on groups for update using (is_admin(id));
create policy groups_delete on groups for delete using (is_admin(id));

-- group_members: lesen Mitglieder; Beitritt nur über join_group(); Admin kann entfernen, jeder kann austreten
create policy gm_select on group_members for select using (is_member(group_id));
create policy gm_delete on group_members for delete using (user_id = auth.uid() or is_admin(group_id));
create policy gm_update on group_members for update using (is_admin(group_id));

-- shopping_runs
create policy runs_select on shopping_runs for select using (is_member(group_id));
create policy runs_insert on shopping_runs for insert with check (is_member(group_id) and shopper_id = auth.uid() and status = 'open');
create policy runs_update on shopping_runs for update using (shopper_id = auth.uid()) with check (shopper_id = auth.uid());

-- orders: lesen eigene + Shopper der Runde
create policy orders_select on orders for select using (user_id = auth.uid() or is_run_shopper(run_id));
create policy orders_insert on orders for insert with check (user_id = auth.uid() and is_run_member(run_id) and run_accepts_orders(run_id) and not is_run_shopper(run_id));
create policy orders_update on orders for update using (user_id = auth.uid() or is_run_shopper(run_id));
create policy orders_delete on orders for delete using (user_id = auth.uid() and run_accepts_orders(run_id));

-- order_items
create policy items_select on order_items for select using (order_owner(order_id) = auth.uid() or is_run_shopper(order_run(order_id)));
create policy items_insert on order_items for insert with check (order_owner(order_id) = auth.uid() and run_accepts_orders(order_run(order_id)) and status = 'open');
create policy items_update on order_items for update using (order_owner(order_id) = auth.uid() or is_run_shopper(order_run(order_id)));
create policy items_delete on order_items for delete using (order_owner(order_id) = auth.uid() and run_accepts_orders(order_run(order_id)));

-- ───────────── Trigger: wer darf welche Spalte ändern ─────────────

create function guard_runs() returns trigger
language plpgsql set search_path = public as $$
begin
  if auth.uid() is null then return new; end if; -- Service-Rolle (Cron) darf alles
  if new.group_id <> old.group_id or new.shopper_id <> old.shopper_id then
    raise exception 'Gruppe und Shopper sind fest';
  end if;
  if old.status in ('done','cancelled') then
    raise exception 'Runde ist abgeschlossen';
  end if;
  -- erlaubte Statuswechsel
  if new.status <> old.status and not (
       (old.status = 'open'     and new.status in ('shopping','cancelled'))
    or (old.status = 'shopping' and new.status in ('settling','cancelled'))
    or (old.status = 'settling' and new.status = 'done')
  ) then
    raise exception 'Statuswechsel % → % nicht erlaubt', old.status, new.status;
  end if;
  if old.status <> 'open' and (new.store <> old.store or new.shop_at <> old.shop_at
     or new.order_deadline <> old.order_deadline or new.payment_mode <> old.payment_mode) then
    raise exception 'Eckdaten nur in offener Runde änderbar';
  end if;
  return new;
end $$;
create trigger guard_runs before update on shopping_runs for each row execute function guard_runs();

create function guard_orders() returns trigger
language plpgsql set search_path = public as $$
declare
  v_run shopping_runs;
  v_is_owner boolean := old.user_id = auth.uid();
  v_is_shopper boolean;
begin
  if auth.uid() is null then return new; end if;
  select * into v_run from shopping_runs where id = old.run_id;
  v_is_shopper := v_run.shopper_id = auth.uid();
  if new.run_id <> old.run_id or new.user_id <> old.user_id then
    raise exception 'Bestellung kann nicht verschoben werden';
  end if;
  if v_run.status in ('done','cancelled') then raise exception 'Runde ist abgeschlossen'; end if;

  -- Besteller: Schätzung, Vorauszahlung (none→sent), settled
  if new.estimate_cents <> old.estimate_cents and not (v_is_owner and v_run.status = 'open') then
    raise exception 'Schätzung nur vom Besteller in offener Runde';
  end if;
  if new.prepaid_cents <> old.prepaid_cents and not (v_is_owner and old.prepaid_status = 'none') then
    raise exception 'Vorauszahlung nur vom Besteller, solange nicht gemeldet';
  end if;
  if new.prepaid_status <> old.prepaid_status and not (
       (v_is_owner and old.prepaid_status = 'none' and new.prepaid_status = 'sent' and v_run.payment_mode in ('prepay','both'))
    or (v_is_owner and old.prepaid_status = 'sent' and new.prepaid_status = 'none')
    or (v_is_shopper and old.prepaid_status = 'sent' and new.prepaid_status in ('confirmed','none'))
  ) then
    raise exception 'Vorauszahlungsstatus darf so nicht geändert werden';
  end if;
  if new.settled <> old.settled and not (v_is_owner and v_run.status = 'settling') then
    raise exception 'Nur der Besteller bestätigt in der Abrechnung';
  end if;
  -- Shopper: final_cents, received
  if new.final_cents is distinct from old.final_cents and not (v_is_shopper and v_run.status = 'settling') then
    raise exception 'Endbetrag setzt nur der Shopper in der Abrechnung';
  end if;
  if new.received <> old.received and not (v_is_shopper and v_run.status = 'settling') then
    raise exception 'Nur der Shopper bestätigt den Geldeingang';
  end if;
  return new;
end $$;
create trigger guard_orders before update on orders for each row execute function guard_orders();

create function guard_items() returns trigger
language plpgsql set search_path = public as $$
declare
  v_run shopping_runs;
  v_owner uuid;
  v_count int;
begin
  if auth.uid() is null then return coalesce(new, old); end if;
  select r.* into v_run from shopping_runs r join orders o on o.run_id = r.id
    where o.id = coalesce(new.order_id, old.order_id);
  select user_id into v_owner from orders where id = coalesce(new.order_id, old.order_id);

  if tg_op = 'INSERT' then
    if v_run.max_items_per_person is not null then
      select count(*) into v_count from order_items where order_id = new.order_id;
      if v_count >= v_run.max_items_per_person then
        raise exception 'Höchstens % Artikel pro Person', v_run.max_items_per_person;
      end if;
    end if;
    return new;
  end if;

  if tg_op = 'UPDATE' then
    if new.order_id <> old.order_id then raise exception 'Artikel kann nicht verschoben werden'; end if;
    -- Inhalt: nur Besteller vor Bestellschluss
    if (new.text, new.quantity, coalesce(new.note,''), new.substitute, coalesce(new.category,''))
       is distinct from (old.text, old.quantity, coalesce(old.note,''), old.substitute, coalesce(old.category,'')) then
      if not (v_owner = auth.uid() and v_run.status = 'open' and v_run.order_deadline > now()) then
        raise exception 'Nach Bestellschluss sind Änderungen gesperrt';
      end if;
    end if;
    -- Status: nur Shopper beim Einkaufen
    if new.status <> old.status and not (v_run.shopper_id = auth.uid() and v_run.status in ('shopping','settling')) then
      raise exception 'Artikelstatus setzt nur der Shopper beim Einkauf';
    end if;
    return new;
  end if;
  return old;
end $$;
create trigger guard_items before insert or update on order_items for each row execute function guard_items();

-- Gruppenersteller wird Admin
create function add_creator_as_admin() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into group_members (group_id, user_id, role) values (new.id, new.created_by, 'admin');
  return new;
end $$;
create trigger add_creator_as_admin after insert on groups for each row execute function add_creator_as_admin();

-- Profil automatisch anlegen, Name aus E-Mail
create function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, display_name) values (new.id, split_part(new.email, '@', 1));
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function handle_new_user();

-- ───────────── RPC-Funktionen ─────────────

-- IBAN nur für Mitglieder einer aktiven Runde dieses Shoppers
create function get_shopper_payout(p_run_id uuid)
returns table (iban text, account_holder text)
language sql stable security definer set search_path = public as $$
  select pd.iban, pd.account_holder
  from shopping_runs r
  join payout_details pd on pd.user_id = r.shopper_id
  join group_members gm on gm.group_id = r.group_id and gm.user_id = auth.uid()
  where r.id = p_run_id
    and r.status in ('open','shopping','settling')
    and r.payment_mode in ('prepay','both','postpay');
$$;
-- Hinweis: 'postpay' ist hier bewusst dabei, damit der Nachzahl-QR in der Abrechnung funktioniert.

-- Einladung ansehen (ohne Mitglied zu sein)
create function get_invite(p_token text)
returns table (group_id uuid, name text, member_count int, already_member boolean)
language sql stable security definer set search_path = public as $$
  select g.id, g.name, (select count(*)::int from group_members where group_id = g.id),
         exists (select 1 from group_members where group_id = g.id and user_id = auth.uid())
  from groups g where g.invite_token = p_token;
$$;

-- Beitritt über Einladungslink
create function join_group(p_token text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_group uuid;
begin
  if auth.uid() is null then raise exception 'Nicht angemeldet'; end if;
  select id into v_group from groups where invite_token = p_token;
  if v_group is null then raise exception 'Einladung ungültig'; end if;
  insert into group_members (group_id, user_id) values (v_group, auth.uid()) on conflict do nothing;
  return v_group;
end $$;

-- Neuer Einladungslink (alter wird ungültig)
create function rotate_invite(p_group uuid) returns text
language plpgsql security definer set search_path = public as $$
declare v_token text;
begin
  if not is_admin(p_group) then raise exception 'Nur Admins'; end if;
  update groups set invite_token = encode(extensions.gen_random_bytes(12), 'hex') where id = p_group returning invite_token into v_token;
  return v_token;
end $$;

-- Rundendetail: Anzahl Bestellungen/Artikel ohne fremde Inhalte zu zeigen
create function run_order_stats(p_run uuid)
returns table (orders int, items int)
language sql stable security definer set search_path = public as $$
  select count(distinct o.id)::int, count(i.id)::int
  from orders o left join order_items i on i.order_id = o.id
  where o.run_id = p_run and is_run_member(p_run)
    and exists (select 1 from order_items x where x.order_id = o.id);
$$;

-- Runde abschließen, wenn alle bezahlt und erhalten haben
create function maybe_finish_run() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_open int;
begin
  if (select status from shopping_runs where id = new.run_id) <> 'settling' then return new; end if;
  select count(*) into v_open from orders o
    where o.run_id = new.run_id and exists (select 1 from order_items i where i.order_id = o.id)
      and not (o.settled and o.received);
  if v_open = 0 then
    update shopping_runs set status = 'done' where id = new.run_id;
  end if;
  return new;
end $$;
create trigger maybe_finish_run after update of settled, received on orders for each row execute function maybe_finish_run();

-- ───────────── Realtime ─────────────
alter publication supabase_realtime add table orders, order_items, shopping_runs;

-- ───────────── Storage: Bon-Fotos ─────────────
insert into storage.buckets (id, name, public) values ('receipts', 'receipts', false) on conflict do nothing;

-- Ordnername → Runden-ID; liefert null statt Fehler, wenn der Name keine UUID ist
create function public.receipt_run(p_name text) returns uuid
language plpgsql immutable set search_path = public as $$
begin
  return ((storage.foldername(p_name))[1])::uuid;
exception when others then
  return null;
end $$;

create policy receipts_read on storage.objects for select
  using (bucket_id = 'receipts' and public.is_run_member(public.receipt_run(name)));
create policy receipts_write on storage.objects for insert
  with check (bucket_id = 'receipts' and public.is_run_shopper(public.receipt_run(name)));
create policy receipts_update on storage.objects for update
  using (bucket_id = 'receipts' and public.is_run_shopper(public.receipt_run(name)));
