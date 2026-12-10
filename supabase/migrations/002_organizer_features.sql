-- 002: organizer features.
-- Run once in the Supabase SQL Editor, after schema.sql.
--
--   * raffles: prize photo, description, organizer WhatsApp, active/finished status
--   * ticket_contacts: buyer full name + phone, PRIVATE (RLS on, no policies);
--     only the organizer sees it through admin_tickets()
--   * create_raffle / reserve_ticket gain optional arguments (old calls still work)
--   * update_raffle, delete_raffle, admin_set_ticket, admin_tickets for the organizer

alter table public.raffles
  add column if not exists image_url       text,
  add column if not exists description     text,
  add column if not exists organizer_phone text,
  add column if not exists status          text not null default 'active'
    check (status in ('active', 'finished'));

create table if not exists public.ticket_contacts (
  raffle_id  uuid not null,
  number     int  not null,
  full_name  text,
  phone      text,
  updated_at timestamptz not null default now(),
  primary key (raffle_id, number),
  foreign key (raffle_id, number)
    references public.tickets (raffle_id, number) on delete cascade
);

alter table public.ticket_contacts enable row level security;
-- No policies on purpose: buyer phones never leave the database through the API.

-- ---------------------------------------------------------------------------
-- create_raffle (replaces the 4-argument version)
-- ---------------------------------------------------------------------------

drop function if exists public.create_raffle(text, text, int, numeric);

create or replace function public.create_raffle(
  p_name            text,
  p_prize           text,
  p_total           int,
  p_price           numeric default 0,
  p_image_url       text    default null,
  p_description     text    default null,
  p_organizer_phone text    default null
) returns jsonb
language plpgsql security definer
set search_path = public, extensions
as $$
declare
  v_seed text := encode(gen_random_bytes(32), 'hex');
  v_id   uuid;
  v_key  uuid := gen_random_uuid();
begin
  insert into raffles (name, prize, total_numbers, price, image_url, description,
                       organizer_phone, seed_hash)
  values (trim(p_name), trim(p_prize), p_total, coalesce(p_price, 0),
          nullif(trim(p_image_url), ''), nullif(trim(p_description), ''),
          nullif(regexp_replace(coalesce(p_organizer_phone, ''), '[^0-9]', '', 'g'), ''),
          encode(digest(v_seed, 'sha256'), 'hex'))
  returning id into v_id;

  insert into raffle_secrets (raffle_id, admin_key, seed)
  values (v_id, v_key, v_seed);

  return jsonb_build_object('raffle_id', v_id, 'admin_key', v_key);
end;
$$;

-- ---------------------------------------------------------------------------
-- reserve_ticket (replaces the 3-argument version; phone is stored privately)
-- ---------------------------------------------------------------------------

drop function if exists public.reserve_ticket(uuid, int, text);

create or replace function public.reserve_ticket(
  p_raffle uuid,
  p_number int,
  p_alias  text,
  p_phone  text default null
) returns void
language plpgsql security definer
set search_path = public, extensions
as $$
declare
  v_total  int;
  v_drawn  timestamptz;
  v_status text;
  v_phone  text := nullif(regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g'), '');
begin
  select total_numbers, drawn_at, status into v_total, v_drawn, v_status
  from raffles where id = p_raffle;

  if v_total is null then
    raise exception 'raffle not found';
  end if;
  if v_drawn is not null then
    raise exception 'raffle already drawn';
  end if;
  if v_status = 'finished' then
    raise exception 'raffle finished';
  end if;
  if p_number < 1 or p_number > v_total then
    raise exception 'number out of range';
  end if;

  insert into tickets (raffle_id, number, holder_alias)
  values (p_raffle, p_number, trim(p_alias));

  if v_phone is not null then
    insert into ticket_contacts (raffle_id, number, phone)
    values (p_raffle, p_number, v_phone);
  end if;
exception
  when unique_violation then
    raise exception 'number already taken';
end;
$$;

-- ---------------------------------------------------------------------------
-- update_raffle (organizer)
-- ---------------------------------------------------------------------------

create or replace function public.update_raffle(
  p_raffle          uuid,
  p_admin_key       uuid,
  p_name            text,
  p_prize           text,
  p_price           numeric,
  p_image_url       text,
  p_description     text,
  p_organizer_phone text,
  p_status          text
) returns void
language plpgsql security definer
set search_path = public, extensions
as $$
begin
  if not exists (
    select 1 from raffle_secrets
    where raffle_id = p_raffle and admin_key = p_admin_key
  ) then
    raise exception 'invalid admin key';
  end if;

  update raffles
  set name            = trim(p_name),
      prize           = trim(p_prize),
      price           = coalesce(p_price, 0),
      image_url       = nullif(trim(coalesce(p_image_url, '')), ''),
      description     = nullif(trim(coalesce(p_description, '')), ''),
      organizer_phone = nullif(regexp_replace(coalesce(p_organizer_phone, ''), '[^0-9]', '', 'g'), ''),
      status          = coalesce(p_status, status)
  where id = p_raffle;
end;
$$;

-- ---------------------------------------------------------------------------
-- delete_raffle (organizer)
-- ---------------------------------------------------------------------------

create or replace function public.delete_raffle(
  p_raffle    uuid,
  p_admin_key uuid
) returns void
language plpgsql security definer
set search_path = public, extensions
as $$
begin
  if not exists (
    select 1 from raffle_secrets
    where raffle_id = p_raffle and admin_key = p_admin_key
  ) then
    raise exception 'invalid admin key';
  end if;

  delete from raffles where id = p_raffle;
end;
$$;

-- ---------------------------------------------------------------------------
-- admin_set_ticket (organizer): assign or edit a number's buyer and status.
-- Creates the ticket when the number is free. p_status: 'reserved' | 'paid'
-- ---------------------------------------------------------------------------

create or replace function public.admin_set_ticket(
  p_raffle    uuid,
  p_admin_key uuid,
  p_number    int,
  p_alias     text,
  p_full_name text,
  p_phone     text,
  p_status    text
) returns void
language plpgsql security definer
set search_path = public, extensions
as $$
declare
  v_total int;
  v_phone text := nullif(regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g'), '');
begin
  if not exists (
    select 1 from raffle_secrets
    where raffle_id = p_raffle and admin_key = p_admin_key
  ) then
    raise exception 'invalid admin key';
  end if;

  select total_numbers into v_total from raffles where id = p_raffle and drawn_at is null;
  if v_total is null then
    raise exception 'raffle already drawn';
  end if;
  if p_number < 1 or p_number > v_total then
    raise exception 'number out of range';
  end if;

  insert into tickets (raffle_id, number, holder_alias, status)
  values (p_raffle, p_number, trim(p_alias), coalesce(p_status, 'reserved'))
  on conflict (raffle_id, number) do update
    set holder_alias = excluded.holder_alias,
        status       = excluded.status;

  insert into ticket_contacts (raffle_id, number, full_name, phone)
  values (p_raffle, p_number, nullif(trim(coalesce(p_full_name, '')), ''), v_phone)
  on conflict (raffle_id, number) do update
    set full_name  = excluded.full_name,
        phone      = excluded.phone,
        updated_at = now();
end;
$$;

-- ---------------------------------------------------------------------------
-- admin_tickets (organizer): every taken number with its private contact.
-- ---------------------------------------------------------------------------

create or replace function public.admin_tickets(
  p_raffle    uuid,
  p_admin_key uuid
) returns table (
  number       int,
  holder_alias text,
  status       text,
  full_name    text,
  phone        text,
  created_at   timestamptz
)
language sql security definer
set search_path = public, extensions
as $$
  select t.number, t.holder_alias, t.status, c.full_name, c.phone, t.created_at
  from tickets t
  left join ticket_contacts c
    on c.raffle_id = t.raffle_id and c.number = t.number
  where t.raffle_id = p_raffle
    and exists (
      select 1 from raffle_secrets s
      where s.raffle_id = p_raffle and s.admin_key = p_admin_key
    )
  order by t.number;
$$;
