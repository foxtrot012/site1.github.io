-- Kam’s Shop: security and role policies for the super-admin panel.
-- Run once, after catalogue.sql and profiles.sql.
-- This file does not assign an admin. The owner account must be approved separately.

create table public.site_admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.site_admins enable row level security;
revoke all on table public.site_admins from public, anon, authenticated;

create function public.is_site_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from public.site_admins
    where user_id = (select auth.uid())
  );
$function$;

revoke all on function public.is_site_admin() from public, anon;
grant execute on function public.is_site_admin() to authenticated;

alter table public.products enable row level security;
grant select, insert, update on public.products to authenticated;
grant usage, select on sequence public.products_id_seq to authenticated;

create policy "Site admins can read every product"
  on public.products
  for select
  to authenticated
  using ((select public.is_site_admin()));

create policy "Site admins can add products"
  on public.products
  for insert
  to authenticated
  with check ((select public.is_site_admin()));

create policy "Site admins can update products"
  on public.products
  for update
  to authenticated
  using ((select public.is_site_admin()))
  with check ((select public.is_site_admin()));

alter table public.profiles enable row level security;

create policy "Site admins can view all profiles"
  on public.profiles
  for select
  to authenticated
  using ((select public.is_site_admin()));

-- After the owner approves the selected Supabase account, assign the first admin with:
-- insert into public.site_admins (user_id)
-- select id from auth.users where email = 'EMAIL_DU_SUPER_ADMIN'
-- on conflict (user_id) do nothing;
