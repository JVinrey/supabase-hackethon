-- Rifa Viva: live, provably fair raffles on Supabase.
-- Run this whole file once in the Supabase SQL Editor.
--
-- Design:
--   * raffles / tickets are public (read-only through the API, RLS enforced).
--   * raffle_secrets holds the organizer key and the draw seed. It has RLS
--     enabled and NO policies, so the API can never read it; only the
--     SECURITY DEFINER functions below touch it.
--   * Every write goes through an RPC: reserve_ticket, set_ticket_status,
--     create_raffle, draw_raffle. The anon key alone cannot write a row.
--   * The draw is commit-reveal: seed_hash = sha256(seed) is published when
--     the raffle is created; the seed is revealed after the draw so anyone
--     can recompute the result (see draw_raffle for the exact formula).

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.raffles (
  id            uuid primary key default gen_random_uuid(),
  name          text not null check (char_length(name) between 1 and 80),
  prize         text not null check (char_length(prize) between 1 and 120),
  total_numbers int  not null check (total_numbers between 10 and 1000),
  price         numeric(10,2) not null default 0 check (price >= 0),
  seed_hash     text not null,                 -- commitment: sha256(seed), public from day one
  seed          text,                          -- revealed only after the draw
  drawn_pool    int[],                         -- sorted paid numbers at draw time
  eliminated    int[] not null default '{}',   -- the two "al agua" numbers
  winner_number int,
  winner_alias  text,
  drawn_at      timestamptz,
  created_at    timestamptz not null default now()
);

create table public.raffle_secrets (
  raffle_id uuid primary key references public.raffles(id) on delete cascade,
  admin_key uuid not null,
  seed      text not null
);

create table public.tickets (
  raffle_id    uuid not null references public.raffles(id) on delete cascade,
  number       int  not null,
  holder_alias text not null check (char_length(holder_alias) between 1 and 30),
  status       text not null default 'reserved' check (status in ('reserved', 'paid')),
  created_at   timestamptz not null default now(),
  primary key (raffle_id, number)
);

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------

alter table public.raffles        enable row level security;
alter table public.raffle_secrets enable row level security;
alter table public.tickets        enable row level security;

create policy "raffles are public"
  on public.raffles for select to anon, authenticated using (true);

create policy "tickets are public"
  on public.tickets for select to anon, authenticated using (true);

-- raffle_secrets: intentionally no policy. Nobody reads it through the API.

-- ---------------------------------------------------------------------------
-- Realtime: broadcast row changes of tickets and raffles to subscribers
-- ---------------------------------------------------------------------------

alter publication supabase_realtime add table public.tickets;
alter publication supabase_realtime add table public.raffles;

-- ---------------------------------------------------------------------------
-- RPC: create_raffle -> { raffle_id, admin_key }
-- ---------------------------------------------------------------------------

create or replace function public.create_raffle(
  p_name  text,
  p_prize text,
  p_total int,
  p_price numeric default 0
) returns jsonb
language plpgsql security definer
set search_path = public, extensions
as $$
declare
  v_seed text := encode(gen_random_bytes(32), 'hex');
  v_id   uuid;
  v_key  uuid := gen_random_uuid();
begin
  insert into raffles (name, prize, total_numbers, price, seed_hash)
  values (trim(p_name), trim(p_prize), p_total, coalesce(p_price, 0),
          encode(digest(v_seed, 'sha256'), 'hex'))
  returning id into v_id;

  insert into raffle_secrets (raffle_id, admin_key, seed)
  values (v_id, v_key, v_seed);

  return jsonb_build_object('raffle_id', v_id, 'admin_key', v_key);
end;
$$;

-- ---------------------------------------------------------------------------
-- RPC: reserve_ticket (anyone). Atomic: the primary key rejects a double take.
-- ---------------------------------------------------------------------------

create or replace function public.reserve_ticket(
  p_raffle uuid,
  p_number int,
  p_alias  text
) returns void
language plpgsql security definer
set search_path = public, extensions
as $$
declare
  v_total int;
  v_drawn timestamptz;
begin
  select total_numbers, drawn_at into v_total, v_drawn
  from raffles where id = p_raffle;

  if v_total is null then
    raise exception 'raffle not found';
  end if;
  if v_drawn is not null then
    raise exception 'raffle already drawn';
  end if;
  if p_number < 1 or p_number > v_total then
    raise exception 'number out of range';
  end if;

  insert into tickets (raffle_id, number, holder_alias)
  values (p_raffle, p_number, trim(p_alias));
exception
  when unique_violation then
    raise exception 'number already taken';
end;
$$;

-- ---------------------------------------------------------------------------
-- RPC: set_ticket_status (organizer only). p_status: 'reserved' | 'paid' | 'free'
-- ---------------------------------------------------------------------------

create or replace function public.set_ticket_status(
  p_raffle    uuid,
  p_admin_key uuid,
  p_number    int,
  p_status    text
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

  if exists (select 1 from raffles where id = p_raffle and drawn_at is not null) then
    raise exception 'raffle already drawn';
  end if;

  if p_status = 'free' then
    delete from tickets where raffle_id = p_raffle and number = p_number;
  else
    update tickets set status = p_status
    where raffle_id = p_raffle and number = p_number;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- RPC: draw_raffle (organizer only). Provably fair, three spins:
--
--   pool    = paid numbers sorted ascending, as CSV ("3,7,12,...")
--   for i in 0, 1, 2:
--     msg_i   = seed || ':' || pool || ':' || i
--     idx_i   = parseInt(first 8 hex chars of sha256(msg_i), 16) mod remaining.length
--     pick_i  = remaining[idx_i]; remove pick_i from remaining
--   picks 0 and 1 are eliminated ("al agua"); pick 2 is the winner.
--
-- Anyone can recompute this in a browser with Web Crypto once the seed is revealed.
-- ---------------------------------------------------------------------------

create or replace function public.draw_raffle(
  p_raffle    uuid,
  p_admin_key uuid
) returns jsonb
language plpgsql security definer
set search_path = public, extensions
as $$
declare
  v_seed      text;
  v_pool      int[];
  v_pool_csv  text;
  v_remaining int[];
  v_elim      int[] := '{}';
  v_winner    int;
  v_alias     text;
  v_idx       int;
  v_pick      int;
  i           int;
begin
  select s.seed into v_seed
  from raffle_secrets s
  where s.raffle_id = p_raffle and s.admin_key = p_admin_key;

  if v_seed is null then
    raise exception 'invalid admin key';
  end if;

  if exists (select 1 from raffles where id = p_raffle and drawn_at is not null) then
    raise exception 'raffle already drawn';
  end if;

  select array_agg(t.number order by t.number) into v_pool
  from tickets t
  where t.raffle_id = p_raffle and t.status = 'paid';

  if coalesce(array_length(v_pool, 1), 0) < 3 then
    raise exception 'need at least 3 paid tickets to draw';
  end if;

  v_pool_csv  := array_to_string(v_pool, ',');
  v_remaining := v_pool;

  for i in 0..2 loop
    v_idx := (
      ('x' || substr(encode(digest(v_seed || ':' || v_pool_csv || ':' || i, 'sha256'), 'hex'), 1, 8))::bit(32)::bigint
      % array_length(v_remaining, 1)
    ) + 1;
    v_pick := v_remaining[v_idx];

    if i < 2 then
      v_elim      := v_elim || v_pick;
      v_remaining := array_remove(v_remaining, v_pick);
    else
      v_winner := v_pick;
    end if;
  end loop;

  select t.holder_alias into v_alias
  from tickets t
  where t.raffle_id = p_raffle and t.number = v_winner;

  update raffles
  set seed          = v_seed,
      drawn_pool    = v_pool,
      eliminated    = v_elim,
      winner_number = v_winner,
      winner_alias  = v_alias,
      drawn_at      = now()
  where id = p_raffle;

  return jsonb_build_object(
    'eliminated',    to_jsonb(v_elim),
    'winner_number', v_winner,
    'winner_alias',  v_alias,
    'seed',          v_seed,
    'drawn_pool',    to_jsonb(v_pool)
  );
end;
$$;
