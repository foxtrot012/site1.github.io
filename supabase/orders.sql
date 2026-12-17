-- Kam’s Shop: authenticated customer orders with database-verified prices.
-- Run in Supabase SQL Editor after admin.sql.

create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  customer_name text not null check (char_length(btrim(customer_name)) between 2 and 100),
  phone text not null check (char_length(btrim(phone)) between 6 and 40),
  delivery_address text not null check (char_length(btrim(delivery_address)) between 5 and 200),
  city text not null check (char_length(btrim(city)) between 2 and 100),
  payment_method text not null check (payment_method in ('cash_on_delivery', 'orange_money')),
  payment_status text not null default 'unpaid' check (payment_status in ('unpaid', 'paid', 'refunded')),
  items jsonb not null check (jsonb_typeof(items) = 'array'),
  total_gnf bigint not null check (total_gnf >= 0),
  status text not null default 'new' check (status in ('new', 'confirmed', 'preparing', 'shipped', 'delivered', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists orders_user_created_idx
  on public.orders (user_id, created_at desc);
create index if not exists orders_created_idx
  on public.orders (created_at desc);

alter table public.orders enable row level security;
revoke all on table public.orders from public, anon, authenticated;
grant select on table public.orders to authenticated;
grant update (status) on table public.orders to authenticated;

drop policy if exists "Customers and admins can read orders" on public.orders;
create policy "Customers and admins can read orders"
  on public.orders
  for select
  to authenticated
  using ((select auth.uid()) = user_id or (select public.is_site_admin()));

drop policy if exists "Admins can update order status" on public.orders;
create policy "Admins can update order status"
  on public.orders
  for update
  to authenticated
  using ((select public.is_site_admin()))
  with check ((select public.is_site_admin()));

create or replace function public.create_order(
  p_items jsonb,
  p_customer_name text,
  p_phone text,
  p_delivery_address text,
  p_city text,
  p_payment_method text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := (select auth.uid());
  v_order_id uuid := gen_random_uuid();
  v_requested_count integer;
  v_valid_count integer;
  v_total numeric;
  v_items jsonb;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  if p_customer_name is null or char_length(btrim(p_customer_name)) not between 2 and 100
    or p_phone is null or char_length(btrim(p_phone)) not between 6 and 40
    or btrim(p_phone) !~ '^[0-9()+ .-]{6,40}$'
    or p_delivery_address is null or char_length(btrim(p_delivery_address)) not between 5 and 200
    or p_city is null or char_length(btrim(p_city)) not between 2 and 100 then
    raise exception 'Invalid delivery details';
  end if;

  if p_payment_method not in ('cash_on_delivery', 'orange_money') then
    raise exception 'Invalid payment preference';
  end if;

  if jsonb_typeof(p_items) is distinct from 'array'
    or jsonb_array_length(p_items) < 1
    or jsonb_array_length(p_items) > 15 then
    raise exception 'Invalid order items';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_items) as entry(value)
    where jsonb_typeof(entry.value) is distinct from 'object'
      or coalesce(entry.value ->> 'product_id', '') !~ '^[0-9]{1,19}$'
      or coalesce(entry.value ->> 'quantity', '') !~ '^[0-9]{1,3}$'
  ) then
    raise exception 'Invalid order item';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_items) as entry(value)
    group by (entry.value ->> 'product_id')::bigint
    having sum((entry.value ->> 'quantity')::integer) not between 1 and 20
  ) or exists (
    select 1
    from jsonb_array_elements(p_items) as entry(value)
    where (entry.value ->> 'quantity')::integer not between 1 and 20
  ) then
    raise exception 'Invalid item quantity';
  end if;

  select count(distinct (entry.value ->> 'product_id')::bigint)
    into v_requested_count
    from jsonb_array_elements(p_items) as entry(value);

  with requested as (
    select
      (entry.value ->> 'product_id')::bigint as product_id,
      sum((entry.value ->> 'quantity')::integer)::integer as quantity
    from jsonb_array_elements(p_items) as entry(value)
    group by (entry.value ->> 'product_id')::bigint
  ),
  valid_products as (
    select p.id, p.name, p.price_gnf, requested.quantity
    from requested
    join public.products as p on p.id = requested.product_id and p.is_active
  )
  select
    count(*)::integer,
    coalesce(sum(valid_products.price_gnf::numeric * valid_products.quantity), 0),
    coalesce(
      jsonb_agg(
        jsonb_build_object(
          'product_id', valid_products.id,
          'name', valid_products.name,
          'price_gnf', valid_products.price_gnf,
          'quantity', valid_products.quantity
        )
        order by valid_products.id
      ),
      '[]'::jsonb
    )
  into v_valid_count, v_total, v_items
  from valid_products;

  if v_valid_count <> v_requested_count then
    raise exception 'One or more products are no longer available';
  end if;

  if v_total > 9223372036854775807 then
    raise exception 'Order total is too large';
  end if;

  insert into public.orders (
    id, user_id, customer_name, phone, delivery_address, city,
    payment_method, items, total_gnf
  )
  values (
    v_order_id, v_user_id, btrim(p_customer_name), btrim(p_phone),
    btrim(p_delivery_address), btrim(p_city), p_payment_method,
    v_items, v_total::bigint
  );

  return v_order_id;
end;
$function$;

revoke all on function public.create_order(jsonb, text, text, text, text, text) from public, anon;
grant execute on function public.create_order(jsonb, text, text, text, text, text) to authenticated;

create or replace function public.touch_order_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  new.updated_at = pg_catalog.now();
  return new;
end;
$function$;

revoke all on function public.touch_order_updated_at() from public, anon, authenticated;
drop trigger if exists orders_touch_updated_at on public.orders;
create trigger orders_touch_updated_at
  before update on public.orders
  for each row execute function public.touch_order_updated_at();
