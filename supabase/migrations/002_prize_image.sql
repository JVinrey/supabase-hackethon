-- 002: optional prize photo for the raffle poster.
-- Run in the Supabase SQL Editor after schema.sql.

alter table public.raffles add column if not exists image_url text;

-- Replace the 4-argument version so PostgREST has a single candidate.
drop function if exists public.create_raffle(text, text, int, numeric);

create or replace function public.create_raffle(
  p_name      text,
  p_prize     text,
  p_total     int,
  p_price     numeric default 0,
  p_image_url text    default null
) returns jsonb
language plpgsql security definer
set search_path = public, extensions
as $$
declare
  v_seed text := encode(gen_random_bytes(32), 'hex');
  v_id   uuid;
  v_key  uuid := gen_random_uuid();
begin
  insert into raffles (name, prize, total_numbers, price, image_url, seed_hash)
  values (trim(p_name), trim(p_prize), p_total, coalesce(p_price, 0),
          nullif(trim(p_image_url), ''),
          encode(digest(v_seed, 'sha256'), 'hex'))
  returning id into v_id;

  insert into raffle_secrets (raffle_id, admin_key, seed)
  values (v_id, v_key, v_seed);

  return jsonb_build_object('raffle_id', v_id, 'admin_key', v_key);
end;
$$;
