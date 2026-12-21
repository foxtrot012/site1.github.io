-- Gestion des comptes clients Kam’s Shop.
-- À exécuter dans Supabase SQL Editor après profiles.sql et orders.sql.

alter table public.profiles
  add column if not exists is_active boolean not null default true;

create or replace function public.is_account_active()
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from public.profiles as profile
    where profile.id = (select auth.uid())
      and profile.is_active
  );
$function$;

revoke all on function public.is_account_active() from public, anon;
grant execute on function public.is_account_active() to authenticated;

drop policy if exists "Users can view their own profile" on public.profiles;
create policy "Active users can view their own profile"
  on public.profiles
  for select
  to authenticated
  using ((select auth.uid()) = id and is_active);

drop policy if exists "Users can update their own profile" on public.profiles;
create policy "Active users can update their own profile"
  on public.profiles
  for update
  to authenticated
  using ((select auth.uid()) = id and is_active)
  with check ((select auth.uid()) = id and is_active);

drop policy if exists "Customers and admins can read orders" on public.orders;
create policy "Active customers and admins can read orders"
  on public.orders
  for select
  to authenticated
  using (
    ((select auth.uid()) = user_id and (select public.is_account_active()))
    or (select public.is_site_admin())
  );

create or replace function public.reject_orders_for_inactive_accounts()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if not (select public.is_account_active()) then
    raise exception 'This account is disabled';
  end if;
  return new;
end;
$function$;

revoke all on function public.reject_orders_for_inactive_accounts() from public, anon, authenticated;
drop trigger if exists orders_require_active_account on public.orders;
create trigger orders_require_active_account
  before insert on public.orders
  for each row execute function public.reject_orders_for_inactive_accounts();
