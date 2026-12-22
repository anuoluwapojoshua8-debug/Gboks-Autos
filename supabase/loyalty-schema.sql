-- GBOKS AUTOS — Loyalty card schema + RPCs.
-- Run AFTER supabase/schema.sql and supabase/rls-policies.sql in the SQL editor.
-- Safe to re-run (create if not exists / create or replace).
--
-- Design:
--   * No direct table access for anon/authenticated. All reads/writes go
--     through SECURITY DEFINER RPCs below, so stamp/coupon/referral rules
--     are enforced in Postgres, not in the browser.
--   * Admin RPCs check public.is_admin() (from rls-policies.sql).
--   * Enrolment is anon-callable but validated/normalized server-side and
--     rate-limited per phone via loyalty_attempts.
--   * Customer card URL token is a 48-hex-char capability token.
--   * Coupon status 'expired' is computed on read from expires_at; the
--     stored status only moves available -> redeemed.

-- Supabase installs extensions into the `extensions` schema. Pin pgcrypto
-- there, put it on the database search_path for fresh sessions, and qualify
-- call sites as extensions.gen_random_bytes(...) so they resolve regardless
-- of session search_path. Functions also set search_path = public, extensions.
create extension if not exists pgcrypto with schema extensions;
alter database postgres set search_path = public, extensions;

-- ---------------------------------------------------------------- tables
create table if not exists public.loyalty_customers (
  id uuid primary key default gen_random_uuid(),
  phone text not null unique check (phone ~ '^\+234[789][0-9]{9}$'),
  name text not null,
  plate_number text,
  consent_at timestamptz not null default now(),
  whatsapp_opt_out boolean not null default false,
  referral_code text not null unique,
  referred_by uuid references public.loyalty_customers(id) on delete set null,
  last_visit_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.loyalty_cards (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null unique references public.loyalty_customers(id) on delete cascade,
  card_token text not null unique,
  cycle_number int not null default 1 check (cycle_number >= 1),
  created_at timestamptz not null default now()
);

create table if not exists public.loyalty_stamps (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.loyalty_customers(id) on delete cascade,
  card_id uuid references public.loyalty_cards(id) on delete set null,
  cycle_number int not null default 1,
  service_type text not null,
  payment_method text not null check (payment_method in ('cash','transfer')),
  staff_id uuid,
  override_reason text,
  created_at timestamptz not null default now()
);
create index if not exists loyalty_stamps_customer_idx
  on public.loyalty_stamps(customer_id, created_at desc);

create table if not exists public.loyalty_referrals (
  id uuid primary key default gen_random_uuid(),
  referrer_customer_id uuid not null references public.loyalty_customers(id) on delete cascade,
  friend_customer_id uuid not null unique references public.loyalty_customers(id) on delete cascade,
  code_used text,
  status text not null default 'pending' check (status in ('pending','rewarded')),
  rewarded_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.loyalty_messages (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.loyalty_customers(id) on delete cascade,
  kind text not null default 'winback',
  channel text not null default 'whatsapp_manual' check (channel in ('whatsapp_manual','whatsapp_auto')),
  sent_by uuid,
  coupon_id uuid,
  sent_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index if not exists loyalty_messages_customer_idx
  on public.loyalty_messages(customer_id, sent_at desc);

create table if not exists public.loyalty_coupons (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.loyalty_customers(id) on delete cascade,
  type text not null check (type in (
    'labour_10pct','free_car_wash','free_oil_change','free_wiper_blades','free_inspection')),
  code text not null unique,
  status text not null default 'available' check (status in ('available','redeemed','expired')),
  issued_at timestamptz not null default now(),
  expires_at timestamptz not null,
  redeemed_at timestamptz,
  redeemed_by uuid,
  cycle_number int,
  referral_id uuid references public.loyalty_referrals(id) on delete set null,
  winback_message_id uuid references public.loyalty_messages(id) on delete set null,
  oil_change_mode text check (oil_change_mode in ('labour_only','full_free'))
);
create index if not exists loyalty_coupons_customer_idx
  on public.loyalty_coupons(customer_id, issued_at desc);
-- Exactly one milestone coupon per customer+cycle+type.
create unique index if not exists loyalty_coupons_cycle_type_uidx
  on public.loyalty_coupons(customer_id, cycle_number, type)
  where cycle_number is not null;
-- Exactly one referral coupon per customer per referral.
create unique index if not exists loyalty_coupons_referral_uidx
  on public.loyalty_coupons(referral_id, customer_id)
  where referral_id is not null;

create table if not exists public.loyalty_audit_log (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid,
  action text not null,
  customer_id uuid references public.loyalty_customers(id) on delete set null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists loyalty_audit_customer_idx
  on public.loyalty_audit_log(customer_id, created_at desc);

create table if not exists public.loyalty_settings (
  id int primary key check (id = 1),
  oil_change_mode text not null default 'labour_only'
    check (oil_change_mode in ('labour_only','full_free')),
  updated_at timestamptz not null default now()
);
insert into public.loyalty_settings (id, oil_change_mode)
values (1, 'labour_only') on conflict (id) do nothing;

create table if not exists public.loyalty_attempts (
  id uuid primary key default gen_random_uuid(),
  phone text not null,
  action text not null,
  created_at timestamptz not null default now()
);
create index if not exists loyalty_attempts_phone_idx
  on public.loyalty_attempts(phone, action, created_at desc);

-- ---------------------------------------------------------------- helpers
create or replace function public.loyalty_normalize_phone(input text)
returns text language plpgsql immutable set search_path = public, extensions as $$
declare v text;
begin
  v := regexp_replace(coalesce(input,''), '[\s\-()]', '', 'g');
  if v like '+234%' then
    if v ~ '^\+234[789][0-9]{9}$' then return v; else return null; end if;
  elsif v ~ '^234[789][0-9]{9}$' then return '+' || v;
  elsif v ~ '^0[789][0-9]{9}$' then return '+234' || substr(v, 2);
  elsif v ~ '^[789][0-9]{9}$' then return '+234' || v;
  else return null;
  end if;
end $$;

create or replace function public.loyalty_random_code(p_len int)
returns text language plpgsql volatile set search_path = public, extensions as $$
declare
  chars constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  result text := '';
  bytes bytea := extensions.gen_random_bytes(p_len);
  i int;
begin
  for i in 1..p_len loop
    result := result || substr(chars, 1 + (get_byte(bytes, i-1) % length(chars)), 1);
  end loop;
  return result;
end $$;

create or replace function public.loyalty_audit(
  p_actor uuid, p_action text, p_customer uuid, p_meta jsonb)
returns void language plpgsql security definer set search_path = public, extensions as $$
begin
  insert into public.loyalty_audit_log(actor_id, action, customer_id, metadata)
  values (p_actor, p_action, p_customer, coalesce(p_meta, '{}'::jsonb));
end $$;

create or replace function public.loyalty_issue_coupon(
  p_customer uuid, p_type text, p_cycle int default null,
  p_referral_id uuid default null, p_message_id uuid default null,
  p_oil_mode text default null)
returns public.loyalty_coupons language plpgsql security definer set search_path = public, extensions as $$
declare
  v_row public.loyalty_coupons;
  v_expires timestamptz := now() + (case when p_type = 'free_inspection'
    then interval '7 days' else interval '90 days' end);
  v_code text := 'LOY-' || public.loyalty_random_code(8);
begin
  if p_cycle is not null then
    insert into public.loyalty_coupons(customer_id, type, code, expires_at, cycle_number, oil_change_mode)
    values (p_customer, p_type, v_code, v_expires, p_cycle, p_oil_mode)
    on conflict (customer_id, cycle_number, type) where cycle_number is not null do nothing
    returning * into v_row;
    if v_row.id is null then
      select * into v_row from public.loyalty_coupons
      where customer_id = p_customer and cycle_number = p_cycle and type = p_type;
    end if;
  elsif p_referral_id is not null then
    insert into public.loyalty_coupons(customer_id, type, code, expires_at, referral_id)
    values (p_customer, p_type, v_code, v_expires, p_referral_id)
    on conflict (referral_id, customer_id) where referral_id is not null do nothing
    returning * into v_row;
    if v_row.id is null then
      select * into v_row from public.loyalty_coupons
      where referral_id = p_referral_id and customer_id = p_customer;
    end if;
  else
    insert into public.loyalty_coupons(customer_id, type, code, expires_at, winback_message_id)
    values (p_customer, p_type, v_code, v_expires, p_message_id)
    returning * into v_row;
  end if;
  return v_row;
end $$;

create or replace function public.loyalty_coupon_json(c public.loyalty_coupons)
returns jsonb language sql stable set search_path = public, extensions as $$
  select jsonb_build_object(
    'id', c.id, 'customer_id', c.customer_id, 'type', c.type, 'code', c.code,
    'status', case
      when c.status = 'redeemed' or c.redeemed_at is not null then 'redeemed'
      when c.expires_at <= now() then 'expired'
      else 'available' end,
    'issued_at', c.issued_at, 'expires_at', c.expires_at,
    'redeemed_at', c.redeemed_at, 'cycle_number', c.cycle_number,
    'referral_id', c.referral_id, 'oil_change_mode', c.oil_change_mode)
$$;

-- ---------------------------------------------------------------- enrolment
create or replace function public.enroll_loyalty(
  p_phone text, p_name text, p_plate text default null, p_ref_code text default null)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  v_phone text := public.loyalty_normalize_phone(p_phone);
  v_name text := trim(coalesce(p_name,''));
  v_plate text := nullif(upper(trim(coalesce(p_plate,''))), '');
  v_existing public.loyalty_customers;
  v_customer public.loyalty_customers;
  v_card public.loyalty_cards;
  v_referrer public.loyalty_customers;
  v_attempts int;
  v_code text;
begin
  if v_phone is null then raise exception 'invalid_phone'; end if;
  if length(v_name) < 2 then raise exception 'invalid_name'; end if;

  -- Per-phone rate limit (1h window), counted in Postgres.
  insert into public.loyalty_attempts(phone, action) values (v_phone, 'enroll');
  delete from public.loyalty_attempts
    where phone = v_phone and created_at < now() - interval '1 day';
  select count(*) into v_attempts from public.loyalty_attempts
    where phone = v_phone and action = 'enroll'
      and created_at > now() - interval '1 hour';
  if v_attempts > 10 then raise exception 'rate_limited'; end if;

  -- Duplicate enrolment by phone returns the existing card.
  select * into v_existing from public.loyalty_customers where phone = v_phone;
  if found then
    if v_existing.plate_number is null and v_plate is not null then
      update public.loyalty_customers set plate_number = v_plate
      where id = v_existing.id returning * into v_existing;
    end if;
    select * into v_card from public.loyalty_cards where customer_id = v_existing.id;
    perform public.loyalty_audit(null, 'enroll_duplicate', v_existing.id,
      jsonb_build_object('phone', v_phone));
    return jsonb_build_object(
      'customer_id', v_existing.id, 'card_token', v_card.card_token,
      'referral_code', v_existing.referral_code, 'name', v_existing.name,
      'existing', true);
  end if;

  -- Optional referral: silently ignore unknown codes.
  if nullif(trim(coalesce(p_ref_code,'')), '') is not null then
    select * into v_referrer from public.loyalty_customers
    where referral_code = upper(trim(p_ref_code));
    if not found then v_referrer := null; end if;
  end if;

  loop
    v_code := public.loyalty_random_code(8);
    begin
      insert into public.loyalty_customers(phone, name, plate_number, referral_code, referred_by)
      values (v_phone, v_name, v_plate, v_code,
        case when v_referrer.id is not null and v_referrer.phone <> v_phone
             then v_referrer.id else null end)
      returning * into v_customer;
      exit;
    exception when unique_violation then
      -- phone race or code collision: retry once via existing path
      select * into v_existing from public.loyalty_customers where phone = v_phone;
      if found then
        select * into v_card from public.loyalty_cards where customer_id = v_existing.id;
        return jsonb_build_object(
          'customer_id', v_existing.id, 'card_token', v_card.card_token,
          'referral_code', v_existing.referral_code, 'name', v_existing.name,
          'existing', true);
      end if;
    end;
  end loop;

  insert into public.loyalty_cards(customer_id, card_token)
  values (v_customer.id, encode(extensions.gen_random_bytes(24), 'hex'))
  returning * into v_card;

  if v_customer.referred_by is not null then
    insert into public.loyalty_referrals(referrer_customer_id, friend_customer_id, code_used)
    values (v_customer.referred_by, v_customer.id, upper(trim(p_ref_code)))
    on conflict (friend_customer_id) do nothing;
  end if;

  perform public.loyalty_audit(null, 'enroll', v_customer.id,
    jsonb_build_object('phone', v_phone, 'referred_by', v_customer.referred_by));

  return jsonb_build_object(
    'customer_id', v_customer.id, 'card_token', v_card.card_token,
    'referral_code', v_customer.referral_code, 'name', v_customer.name,
    'existing', false);
end $$;

-- ---------------------------------------------------------------- card view
create or replace function public.get_loyalty_card(p_token text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  v_card public.loyalty_cards;
  v_cust public.loyalty_customers;
  v_cycle int;
begin
  select * into v_card from public.loyalty_cards where card_token = trim(coalesce(p_token,''));
  if not found then return null; end if;
  select * into v_cust from public.loyalty_customers where id = v_card.customer_id;

  select coalesce(max(cycle_number), v_card.cycle_number, 1) into v_cycle
  from public.loyalty_stamps where customer_id = v_cust.id;

  return jsonb_build_object(
    'customer', jsonb_build_object(
      'id', v_cust.id, 'name', v_cust.name, 'phone', v_cust.phone,
      'plate_number', v_cust.plate_number, 'referral_code', v_cust.referral_code,
      'whatsapp_opt_out', v_cust.whatsapp_opt_out, 'created_at', v_cust.created_at),
    'card_token', v_card.card_token,
    'cycle_number', v_cycle,
    'stamps_in_cycle', (select count(*) from public.loyalty_stamps
      where customer_id = v_cust.id and cycle_number = v_cycle),
    'stamps_total', (select count(*) from public.loyalty_stamps
      where customer_id = v_cust.id),
    'last_visit_at', coalesce(v_cust.last_visit_at,
      (select max(created_at) from public.loyalty_stamps where customer_id = v_cust.id)),
    'stamps', coalesce((select jsonb_agg(jsonb_build_object(
        'service_type', s.service_type, 'payment_method', s.payment_method,
        'created_at', s.created_at, 'cycle_number', s.cycle_number)
        order by s.created_at)
      from public.loyalty_stamps s
      where s.customer_id = v_cust.id and s.cycle_number = v_cycle), '[]'::jsonb),
    'coupons', coalesce((select jsonb_agg(public.loyalty_coupon_json(c.*) order by c.issued_at desc)
      from public.loyalty_coupons c where c.customer_id = v_cust.id), '[]'::jsonb),
    'pending_rewards', (select count(*) from public.loyalty_coupons c
      where c.customer_id = v_cust.id and c.status <> 'redeemed'
        and c.redeemed_at is null and c.expires_at > now()),
    'referrals_made', (select count(*) from public.loyalty_referrals
      where referrer_customer_id = v_cust.id),
    'referrals_rewarded', (select count(*) from public.loyalty_referrals
      where referrer_customer_id = v_cust.id and status = 'rewarded'),
    'oil_change_mode', (select oil_change_mode from public.loyalty_settings where id = 1));
end $$;

-- Customer-side opt-out (token holder = the customer).
create or replace function public.set_loyalty_opt_out(p_token text, p_opt_out boolean)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare v_card public.loyalty_cards;
begin
  select * into v_card from public.loyalty_cards where card_token = trim(coalesce(p_token,''));
  if not found then raise exception 'card_not_found'; end if;
  update public.loyalty_customers set whatsapp_opt_out = p_opt_out
  where id = v_card.customer_id;
  perform public.loyalty_audit(null, 'opt_out_changed', v_card.customer_id,
    jsonb_build_object('opt_out', p_opt_out, 'source', 'card'));
  return jsonb_build_object('customer_id', v_card.customer_id, 'whatsapp_opt_out', p_opt_out);
end $$;

-- ---------------------------------------------------------------- admin
create or replace function public.admin_search_loyalty(p_query text default '')
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare v_q text := '%' || trim(coalesce(p_query,'')) || '%';
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  return coalesce((
    select jsonb_agg(item order by item->>'created_at' desc)
    from (
      select jsonb_build_object(
        'id', c.id, 'name', c.name, 'phone', c.phone, 'plate_number', c.plate_number,
        'referral_code', c.referral_code, 'whatsapp_opt_out', c.whatsapp_opt_out,
        'created_at', c.created_at,
        'stamps_total', (select count(*) from public.loyalty_stamps s where s.customer_id = c.id),
        'stamps_in_cycle', (select count(*) from public.loyalty_stamps s
          where s.customer_id = c.id and s.cycle_number =
            coalesce((select max(cycle_number) from public.loyalty_stamps s2 where s2.customer_id = c.id), 1)),
        'pending_rewards', (select count(*) from public.loyalty_coupons cp
          where cp.customer_id = c.id and cp.status <> 'redeemed'
            and cp.redeemed_at is null and cp.expires_at > now()),
        'last_visit_at', c.last_visit_at,
        'referrals_made', (select count(*) from public.loyalty_referrals r where r.referrer_customer_id = c.id),
        'card_token', (select card_token from public.loyalty_cards card where card.customer_id = c.id)
      ) as item
      from public.loyalty_customers c
      where trim(coalesce(p_query,'')) = ''
         or c.name ilike v_q or c.phone ilike v_q
         or coalesce(c.plate_number,'') ilike v_q or c.referral_code ilike v_q
      order by c.created_at desc limit 100
    ) t), '[]'::jsonb);
end $$;

create or replace function public.admin_get_loyalty_customer(p_customer_id uuid)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare v_cust public.loyalty_customers; v_card public.loyalty_cards; v_cycle int;
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  select * into v_cust from public.loyalty_customers where id = p_customer_id;
  if not found then raise exception 'customer_not_found'; end if;
  select * into v_card from public.loyalty_cards where customer_id = v_cust.id;
  select coalesce(max(cycle_number), 1) into v_cycle
  from public.loyalty_stamps where customer_id = v_cust.id;

  return jsonb_build_object(
    'customer', jsonb_build_object(
      'id', v_cust.id, 'name', v_cust.name, 'phone', v_cust.phone,
      'plate_number', v_cust.plate_number, 'referral_code', v_cust.referral_code,
      'whatsapp_opt_out', v_cust.whatsapp_opt_out, 'created_at', v_cust.created_at,
      'referred_by', v_cust.referred_by),
    'card_token', v_card.card_token,
    'cycle_number', v_cycle,
    'stamps_in_cycle', (select count(*) from public.loyalty_stamps
      where customer_id = v_cust.id and cycle_number = v_cycle),
    'stamps_total', (select count(*) from public.loyalty_stamps where customer_id = v_cust.id),
    'last_visit_at', coalesce(v_cust.last_visit_at,
      (select max(created_at) from public.loyalty_stamps where customer_id = v_cust.id)),
    'oil_change_mode', (select oil_change_mode from public.loyalty_settings where id = 1),
    'stamps', coalesce((select jsonb_agg(x order by x->>'created_at' desc) from (
        select jsonb_build_object('id', s.id, 'service_type', s.service_type,
          'payment_method', s.payment_method, 'created_at', s.created_at,
          'cycle_number', s.cycle_number, 'override_reason', s.override_reason) as x
        from public.loyalty_stamps s where s.customer_id = v_cust.id
        order by s.created_at desc limit 100) t), '[]'::jsonb),
    'coupons', coalesce((select jsonb_agg(public.loyalty_coupon_json(c.*) order by c.issued_at desc)
      from public.loyalty_coupons c where c.customer_id = v_cust.id), '[]'::jsonb),
    'referrals_out', coalesce((select jsonb_agg(jsonb_build_object(
        'id', r.id, 'status', r.status, 'rewarded_at', r.rewarded_at,
        'friend_name', f.name, 'friend_phone', f.phone) order by r.created_at desc)
      from public.loyalty_referrals r
      join public.loyalty_customers f on f.id = r.friend_customer_id
      where r.referrer_customer_id = v_cust.id), '[]'::jsonb),
    'referrer', (select jsonb_build_object('name', rc.name, 'phone', rc.phone)
      from public.loyalty_customers rc where rc.id = v_cust.referred_by),
    'messages', coalesce((select jsonb_agg(jsonb_build_object(
        'id', m.id, 'kind', m.kind, 'channel', m.channel, 'sent_at', m.sent_at) order by m.sent_at desc)
      from public.loyalty_messages m where m.customer_id = v_cust.id), '[]'::jsonb),
    'audit', coalesce((select jsonb_agg(x order by x->>'created_at' desc) from (
        select jsonb_build_object('action', a.action, 'metadata', a.metadata,
          'created_at', a.created_at) as x
        from public.loyalty_audit_log a where a.customer_id = v_cust.id
        order by a.created_at desc limit 20) t), '[]'::jsonb));
end $$;

create or replace function public.admin_add_stamp(
  p_customer_id uuid, p_payment_method text, p_service_type text,
  p_override_reason text default null)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  v_cust public.loyalty_customers;
  v_card public.loyalty_cards;
  v_oil_mode text;
  v_today_count int;
  v_total_before int;
  v_in_cycle int;
  v_cycle int;
  v_count_after int;
  v_stamp public.loyalty_stamps;
  v_issued jsonb := '[]'::jsonb;
  v_coupon public.loyalty_coupons;
  v_ref public.loyalty_referrals;
  v_referral_rewarded boolean := false;
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  if p_payment_method not in ('cash','transfer') then raise exception 'invalid_payment_method'; end if;
  if length(trim(coalesce(p_service_type,''))) < 2 then raise exception 'invalid_service_type'; end if;

  select * into v_cust from public.loyalty_customers where id = p_customer_id for update;
  if not found then raise exception 'customer_not_found'; end if;
  select * into v_card from public.loyalty_cards where customer_id = v_cust.id for update;
  if not found then raise exception 'customer_not_found'; end if;
  select oil_change_mode into v_oil_mode from public.loyalty_settings where id = 1;

  -- Anti-fraud: max 1 stamp per customer per day (Lagos date) unless override.
  select count(*) into v_today_count from public.loyalty_stamps
  where customer_id = v_cust.id
    and (created_at at time zone 'Africa/Lagos')::date
        = (now() at time zone 'Africa/Lagos')::date;
  if v_today_count >= 1 and nullif(trim(coalesce(p_override_reason,'')), '') is null then
    raise exception 'already_stamped_today';
  end if;

  select count(*) into v_total_before from public.loyalty_stamps where customer_id = v_cust.id;
  select count(*) into v_in_cycle from public.loyalty_stamps
  where customer_id = v_cust.id and cycle_number = v_card.cycle_number;

  v_cycle := v_card.cycle_number;
  if v_in_cycle >= 10 then
    v_cycle := v_card.cycle_number + 1;
    update public.loyalty_cards set cycle_number = v_cycle where id = v_card.id;
    v_count_after := 1;
  else
    v_count_after := v_in_cycle + 1;
  end if;

  insert into public.loyalty_stamps(customer_id, card_id, cycle_number, service_type, payment_method, staff_id, override_reason)
  values (v_cust.id, v_card.id, v_cycle, trim(p_service_type), p_payment_method,
    auth.uid(), nullif(trim(coalesce(p_override_reason,'')), ''))
  returning * into v_stamp;

  update public.loyalty_customers set last_visit_at = now() where id = v_cust.id;

  -- Milestone coupons (exactly once per customer+cycle+type via unique index).
  if v_count_after = 3 then
    v_coupon := public.loyalty_issue_coupon(v_cust.id, 'labour_10pct', v_cycle);
    v_issued := v_issued || jsonb_build_array(public.loyalty_coupon_json(v_coupon));
  elsif v_count_after = 5 then
    v_coupon := public.loyalty_issue_coupon(v_cust.id, 'free_car_wash', v_cycle);
    v_issued := v_issued || jsonb_build_array(public.loyalty_coupon_json(v_coupon));
  elsif v_count_after = 10 then
    v_coupon := public.loyalty_issue_coupon(v_cust.id, 'free_oil_change', v_cycle, null, null, v_oil_mode);
    v_issued := v_issued || jsonb_build_array(public.loyalty_coupon_json(v_coupon));
  end if;

  -- Referral trigger: friend's FIRST completed paid service rewards both sides.
  if v_total_before = 0 and v_cust.referred_by is not null then
    select * into v_ref from public.loyalty_referrals
    where friend_customer_id = v_cust.id and status = 'pending' for update;
    if found then
      v_coupon := public.loyalty_issue_coupon(v_cust.id, 'free_wiper_blades', null, v_ref.id);
      v_issued := v_issued || jsonb_build_array(public.loyalty_coupon_json(v_coupon));
      v_coupon := public.loyalty_issue_coupon(v_ref.referrer_customer_id, 'free_wiper_blades', null, v_ref.id);
      v_issued := v_issued || jsonb_build_array(public.loyalty_coupon_json(v_coupon));
      update public.loyalty_referrals set status = 'rewarded', rewarded_at = now()
      where id = v_ref.id;
      v_referral_rewarded := true;
    end if;
  end if;

  perform public.loyalty_audit(auth.uid(), 'stamp_added', v_cust.id, jsonb_build_object(
    'payment_method', p_payment_method, 'service_type', trim(p_service_type),
    'cycle_number', v_cycle, 'stamps_in_cycle', v_count_after,
    'override_reason', nullif(trim(coalesce(p_override_reason,'')), ''),
    'referral_rewarded', v_referral_rewarded));

  return jsonb_build_object(
    'stamp', jsonb_build_object('id', v_stamp.id, 'created_at', v_stamp.created_at,
      'cycle_number', v_cycle, 'service_type', v_stamp.service_type,
      'payment_method', v_stamp.payment_method),
    'cycle_number', v_cycle, 'stamps_in_cycle', v_count_after,
    'issued_coupons', v_issued, 'referral_rewarded', v_referral_rewarded);
end $$;

create or replace function public.admin_redeem_coupon(p_code text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  v_coupon public.loyalty_coupons;
  v_cust public.loyalty_customers;
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  select * into v_coupon from public.loyalty_coupons
  where code = upper(trim(coalesce(p_code,''))) for update;
  if not found then raise exception 'coupon_not_found'; end if;
  if v_coupon.status = 'redeemed' or v_coupon.redeemed_at is not null then
    raise exception 'already_redeemed';
  end if;
  if v_coupon.expires_at <= now() then
    update public.loyalty_coupons set status = 'expired' where id = v_coupon.id;
    raise exception 'coupon_expired';
  end if;
  update public.loyalty_coupons
  set status = 'redeemed', redeemed_at = now(), redeemed_by = auth.uid()
  where id = v_coupon.id returning * into v_coupon;
  select * into v_cust from public.loyalty_customers where id = v_coupon.customer_id;
  perform public.loyalty_audit(auth.uid(), 'coupon_redeemed', v_coupon.customer_id,
    jsonb_build_object('code', v_coupon.code, 'type', v_coupon.type));
  return jsonb_build_object(
    'coupon', public.loyalty_coupon_json(v_coupon),
    'customer_name', v_cust.name, 'customer_phone', v_cust.phone);
end $$;

create or replace function public.admin_list_winback()
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  return coalesce((
    select jsonb_agg(item order by item->>'last_visit_at')
    from (
      select jsonb_build_object(
        'id', c.id, 'name', c.name, 'phone', c.phone, 'plate_number', c.plate_number,
        'last_visit_at', c.last_visit_at,
        'days_since_visit', (now()::date - c.last_visit_at::date),
        'stamps_total', (select count(*) from public.loyalty_stamps s where s.customer_id = c.id)
      ) as item
      from public.loyalty_customers c
      where c.whatsapp_opt_out = false
        and c.last_visit_at is not null
        and c.last_visit_at <= now() - interval '6 months'
        and not exists (
          select 1 from public.loyalty_messages m
          where m.customer_id = c.id and m.kind = 'winback'
            and m.sent_at > now() - interval '6 months')
      order by c.last_visit_at asc
    ) t), '[]'::jsonb);
end $$;

create or replace function public.admin_mark_winback_sent(p_customer_id uuid)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  v_cust public.loyalty_customers;
  v_msg public.loyalty_messages;
  v_coupon public.loyalty_coupons;
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  select * into v_cust from public.loyalty_customers where id = p_customer_id for update;
  if not found then raise exception 'customer_not_found'; end if;
  if v_cust.whatsapp_opt_out then raise exception 'opted_out'; end if;
  if v_cust.last_visit_at is null or v_cust.last_visit_at > now() - interval '6 months' then
    raise exception 'not_eligible';
  end if;
  if exists (select 1 from public.loyalty_messages m where m.customer_id = v_cust.id
      and m.kind = 'winback' and m.sent_at > now() - interval '6 months') then
    raise exception 'already_sent_recently';
  end if;

  insert into public.loyalty_messages(customer_id, kind, channel, sent_by)
  values (v_cust.id, 'winback', 'whatsapp_manual', auth.uid())
  returning * into v_msg;

  v_coupon := public.loyalty_issue_coupon(v_cust.id, 'free_inspection', null, null, v_msg.id);
  update public.loyalty_messages set coupon_id = v_coupon.id where id = v_msg.id;

  perform public.loyalty_audit(auth.uid(), 'winback_sent', v_cust.id,
    jsonb_build_object('message_id', v_msg.id, 'coupon_code', v_coupon.code));

  return jsonb_build_object(
    'message_id', v_msg.id,
    'coupon', public.loyalty_coupon_json(v_coupon));
end $$;

create or replace function public.admin_set_oil_mode(p_mode text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  if p_mode not in ('labour_only','full_free') then raise exception 'invalid_mode'; end if;
  update public.loyalty_settings set oil_change_mode = p_mode, updated_at = now() where id = 1;
  perform public.loyalty_audit(auth.uid(), 'oil_mode_changed', null,
    jsonb_build_object('oil_change_mode', p_mode));
  return jsonb_build_object('oil_change_mode', p_mode);
end $$;

create or replace function public.admin_get_loyalty_settings()
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  return (select jsonb_build_object('oil_change_mode', oil_change_mode)
    from public.loyalty_settings where id = 1);
end $$;

create or replace function public.admin_set_loyalty_opt_out(p_customer_id uuid, p_opt_out boolean)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  update public.loyalty_customers set whatsapp_opt_out = p_opt_out where id = p_customer_id;
  if not found then raise exception 'customer_not_found'; end if;
  perform public.loyalty_audit(auth.uid(), 'opt_out_changed', p_customer_id,
    jsonb_build_object('opt_out', p_opt_out, 'source', 'admin'));
  return jsonb_build_object('customer_id', p_customer_id, 'whatsapp_opt_out', p_opt_out);
end $$;

-- ---------------------------------------------------------------- security
alter table public.loyalty_customers   enable row level security;
alter table public.loyalty_cards       enable row level security;
alter table public.loyalty_stamps      enable row level security;
alter table public.loyalty_coupons     enable row level security;
alter table public.loyalty_referrals   enable row level security;
alter table public.loyalty_messages    enable row level security;
alter table public.loyalty_audit_log   enable row level security;
alter table public.loyalty_settings    enable row level security;
alter table public.loyalty_attempts    enable row level security;

drop policy if exists "admin_all_loyalty_customers" on public.loyalty_customers;
create policy "admin_all_loyalty_customers" on public.loyalty_customers
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "admin_all_loyalty_cards" on public.loyalty_cards;
create policy "admin_all_loyalty_cards" on public.loyalty_cards
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "admin_all_loyalty_stamps" on public.loyalty_stamps;
create policy "admin_all_loyalty_stamps" on public.loyalty_stamps
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "admin_all_loyalty_coupons" on public.loyalty_coupons;
create policy "admin_all_loyalty_coupons" on public.loyalty_coupons
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "admin_all_loyalty_referrals" on public.loyalty_referrals;
create policy "admin_all_loyalty_referrals" on public.loyalty_referrals
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "admin_all_loyalty_messages" on public.loyalty_messages;
create policy "admin_all_loyalty_messages" on public.loyalty_messages
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "admin_all_loyalty_audit" on public.loyalty_audit_log;
create policy "admin_all_loyalty_audit" on public.loyalty_audit_log
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "admin_all_loyalty_settings" on public.loyalty_settings;
create policy "admin_all_loyalty_settings" on public.loyalty_settings
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
-- loyalty_attempts: deliberately NO policy (RPCs only, security definer).

revoke all on public.loyalty_customers, public.loyalty_cards, public.loyalty_stamps,
  public.loyalty_coupons, public.loyalty_referrals, public.loyalty_messages,
  public.loyalty_audit_log, public.loyalty_settings, public.loyalty_attempts
  from anon, authenticated;

revoke execute on function public.loyalty_issue_coupon(uuid,text,int,uuid,uuid,text) from public, anon, authenticated;
revoke execute on function public.loyalty_audit(uuid,text,uuid,jsonb) from public, anon, authenticated;

grant execute on function public.enroll_loyalty(text,text,text,text) to anon, authenticated;
grant execute on function public.get_loyalty_card(text) to anon, authenticated;
grant execute on function public.set_loyalty_opt_out(text,boolean) to anon, authenticated;
grant execute on function public.admin_search_loyalty(text) to authenticated;
grant execute on function public.admin_get_loyalty_customer(uuid) to authenticated;
grant execute on function public.admin_add_stamp(uuid,text,text,text) to authenticated;
grant execute on function public.admin_redeem_coupon(text) to authenticated;
grant execute on function public.admin_list_winback() to authenticated;
grant execute on function public.admin_mark_winback_sent(uuid) to authenticated;
grant execute on function public.admin_set_oil_mode(text) to authenticated;
grant execute on function public.admin_get_loyalty_settings() to authenticated;
grant execute on function public.admin_set_loyalty_opt_out(uuid,boolean) to authenticated;
