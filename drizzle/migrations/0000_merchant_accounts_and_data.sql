-- Roles
create type public.app_role as enum ('admin', 'user');

create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade not null,
  role public.app_role not null,
  unique (user_id, role)
);
grant select on public.user_roles to authenticated;
grant all on public.user_roles to service_role;
alter table public.user_roles enable row level security;

create or replace function public.has_role(_user_id uuid, _role public.app_role)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.user_roles where user_id = _user_id and role = _role
  )
$$;
revoke execute on function public.has_role(uuid, public.app_role) from public, anon;
grant execute on function public.has_role(uuid, public.app_role) to authenticated, service_role;

create policy "Users read their own roles" on public.user_roles
  for select to authenticated
  using (user_id = (select auth.uid()));

-- Accounts (one per registered email) with approval status
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'suspended')),
  approval_requested_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index profiles_status_idx on public.profiles (status);
grant select on public.profiles to authenticated;
grant all on public.profiles to service_role;
alter table public.profiles enable row level security;

create policy "Own account or admin can read accounts" on public.profiles
  for select to authenticated
  using (
    id = (select auth.uid())
    or (select public.has_role((select auth.uid()), 'admin'))
  );

create or replace function public.is_approved(_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles where id = _user_id and status = 'approved'
  )
$$;
revoke execute on function public.is_approved(uuid) from public, anon;
grant execute on function public.is_approved(uuid) to authenticated, service_role;

-- New sign-ups: the master email is approved and made admin, everyone else waits for approval
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  is_master boolean := lower(coalesce(new.email, '')) = 'abu.hitham.1992@gmail.com';
begin
  insert into public.profiles (id, email, status)
  values (new.id, lower(coalesce(new.email, '')), case when is_master then 'approved' else 'pending' end)
  on conflict (id) do nothing;

  if is_master then
    insert into public.user_roles (user_id, role) values (new.id, 'admin')
    on conflict (user_id, role) do nothing;
  end if;
  return new;
end;
$$;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Merchant asks the master for approval
create or replace function public.request_account_approval()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  update public.profiles
     set approval_requested_at = now(), updated_at = now()
   where id = auth.uid() and status <> 'approved';
end;
$$;
revoke execute on function public.request_account_approval() from public, anon;
grant execute on function public.request_account_approval() to authenticated;

-- Master approves / suspends an account
create or replace function public.set_account_status(_user_id uuid, _status text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.has_role(auth.uid(), 'admin') then
    raise exception 'only the admin can change account status';
  end if;
  if _status not in ('approved', 'suspended', 'pending') then
    raise exception 'invalid status';
  end if;
  if public.has_role(_user_id, 'admin') then
    raise exception 'the admin account cannot be changed';
  end if;
  update public.profiles
     set status = _status, updated_at = now()
   where id = _user_id;
end;
$$;
revoke execute on function public.set_account_status(uuid, text) from public, anon;
grant execute on function public.set_account_status(uuid, text) to authenticated;

-- Merchant data
create table public.orders (
  user_id uuid not null default auth.uid(),
  id text not null,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);
create index orders_user_created_idx on public.orders (user_id, created_at desc);
grant select, insert, update, delete on public.orders to authenticated;
grant all on public.orders to service_role;
alter table public.orders enable row level security;
create policy "Approved merchants manage their own orders" on public.orders
  for all to authenticated
  using (user_id = (select auth.uid()) and (select public.is_approved((select auth.uid()))))
  with check (user_id = (select auth.uid()) and (select public.is_approved((select auth.uid()))));

create table public.shipments (
  user_id uuid not null default auth.uid(),
  id text not null,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);
create index shipments_user_created_idx on public.shipments (user_id, created_at desc);
grant select, insert, update, delete on public.shipments to authenticated;
grant all on public.shipments to service_role;
alter table public.shipments enable row level security;
create policy "Approved merchants manage their own shipments" on public.shipments
  for all to authenticated
  using (user_id = (select auth.uid()) and (select public.is_approved((select auth.uid()))))
  with check (user_id = (select auth.uid()) and (select public.is_approved((select auth.uid()))));

create table public.user_settings (
  user_id uuid primary key default auth.uid(),
  fx_rate numeric not null default 140,
  display_currency text not null default 'SAR',
  notifications_enabled boolean not null default false,
  activity_logs jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);
grant select, insert, update, delete on public.user_settings to authenticated;
grant all on public.user_settings to service_role;
alter table public.user_settings enable row level security;
create policy "Approved merchants manage their own settings" on public.user_settings
  for all to authenticated
  using (user_id = (select auth.uid()) and (select public.is_approved((select auth.uid()))))
  with check (user_id = (select auth.uid()) and (select public.is_approved((select auth.uid()))));

-- Images: each merchant has a private folder named after her user id
create policy "Approved merchants read their own images" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'merchant-images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select public.is_approved((select auth.uid())))
  );
create policy "Approved merchants upload their own images" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'merchant-images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select public.is_approved((select auth.uid())))
  );
create policy "Approved merchants update their own images" on storage.objects
  for update to authenticated
  using (
    bucket_id = 'merchant-images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select public.is_approved((select auth.uid())))
  )
  with check (
    bucket_id = 'merchant-images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select public.is_approved((select auth.uid())))
  );
create policy "Approved merchants delete their own images" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'merchant-images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select public.is_approved((select auth.uid())))
  );