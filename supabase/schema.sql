-- Family Finance / ArmWebb
-- Migration 001: shared family finance database
-- Safe to run on the inspected project where public schema currently has no tables.
-- This migration is additive and does not drop existing data or objects.

begin;

-- 1) User profiles
create table if not exists public.ff_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2) Family households and memberships
create table if not exists public.ff_households (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 1 and 100),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.ff_household_members (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.ff_households(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'admin', 'member')),
  joined_at timestamptz not null default now(),
  unique (household_id, user_id),
  unique (id, household_id)
);

-- 3) Categories. Names are stored in Thai and English for language switching.
create table if not exists public.ff_categories (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.ff_households(id) on delete cascade,
  kind text not null check (kind in ('income', 'expense')),
  name_th text not null,
  name_en text not null,
  icon text,
  color text,
  is_active boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, household_id),
  unique (household_id, kind, name_th)
);

-- 4) Transactions. Rows are retained; deletion in the app should set deleted_at.
create table if not exists public.ff_transactions (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.ff_households(id) on delete cascade,
  category_id uuid,
  kind text not null check (kind in ('income', 'expense')),
  amount numeric(14,2) not null check (amount > 0),
  title text not null check (char_length(trim(title)) between 1 and 180),
  note text,
  transaction_date date not null default current_date,
  created_by uuid references auth.users(id) on delete set null,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint ff_transactions_category_household_fk
    foreign key (category_id, household_id)
    references public.ff_categories(id, household_id)
);

-- 5) Monthly budgets. A null category_id represents the overall household budget.
create table if not exists public.ff_budgets (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.ff_households(id) on delete cascade,
  category_id uuid,
  month_start date not null check (extract(day from month_start) = 1),
  amount numeric(14,2) not null check (amount >= 0),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint ff_budgets_category_household_fk
    foreign key (category_id, household_id)
    references public.ff_categories(id, household_id)
);

create unique index if not exists ff_budgets_household_month_overall_uidx
  on public.ff_budgets (household_id, month_start)
  where category_id is null;

create unique index if not exists ff_budgets_household_category_month_uidx
  on public.ff_budgets (household_id, category_id, month_start)
  where category_id is not null;

-- 6) Invite codes for adding family members.
-- Invite rows are not directly readable by clients; RPC functions handle them.
create table if not exists public.ff_household_invites (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.ff_households(id) on delete cascade,
  invite_code uuid not null unique default gen_random_uuid(),
  role text not null default 'member' check (role in ('admin', 'member')),
  max_uses integer not null default 1 check (max_uses between 1 and 100),
  uses integer not null default 0 check (uses >= 0),
  expires_at timestamptz not null default (now() + interval '7 days'),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

-- 7) Updated-at trigger
create or replace function public.ff_set_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists ff_profiles_set_updated_at on public.ff_profiles;
create trigger ff_profiles_set_updated_at
before update on public.ff_profiles
for each row execute function public.ff_set_updated_at();

drop trigger if exists ff_households_set_updated_at on public.ff_households;
create trigger ff_households_set_updated_at
before update on public.ff_households
for each row execute function public.ff_set_updated_at();

drop trigger if exists ff_categories_set_updated_at on public.ff_categories;
create trigger ff_categories_set_updated_at
before update on public.ff_categories
for each row execute function public.ff_set_updated_at();

drop trigger if exists ff_transactions_set_updated_at on public.ff_transactions;
create trigger ff_transactions_set_updated_at
before update on public.ff_transactions
for each row execute function public.ff_set_updated_at();

drop trigger if exists ff_budgets_set_updated_at on public.ff_budgets;
create trigger ff_budgets_set_updated_at
before update on public.ff_budgets
for each row execute function public.ff_set_updated_at();

-- 8) Automatically create a profile when a Supabase Auth user signs up.
create or replace function public.ff_handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.ff_profiles (user_id, display_name)
  values (
    new.id,
    coalesce(
      nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
      nullif(trim(new.raw_user_meta_data ->> 'name'), ''),
      split_part(coalesce(new.email, ''), '@', 1)
    )
  )
  on conflict (user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists ff_on_auth_user_created on auth.users;
create trigger ff_on_auth_user_created
after insert on auth.users
for each row execute function public.ff_handle_new_user();

-- Backfill profiles for any users already present.
insert into public.ff_profiles (user_id, display_name)
select
  id,
  coalesce(
    nullif(trim(raw_user_meta_data ->> 'full_name'), ''),
    nullif(trim(raw_user_meta_data ->> 'name'), ''),
    split_part(coalesce(email, ''), '@', 1)
  )
from auth.users
on conflict (user_id) do nothing;

-- 9) RLS helper functions. SECURITY DEFINER avoids recursive membership policies.
create or replace function public.ff_is_household_member(p_household_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.ff_household_members m
    where m.household_id = p_household_id
      and m.user_id = auth.uid()
  );
$$;

create or replace function public.ff_is_household_admin(p_household_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.ff_household_members m
    where m.household_id = p_household_id
      and m.user_id = auth.uid()
      and m.role in ('owner', 'admin')
  );
$$;

-- 10) RPC: create a family and make the caller its owner.
create or replace function public.ff_create_household(p_name text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_household_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  if p_name is null or char_length(trim(p_name)) not between 1 and 100 then
    raise exception 'Household name must be between 1 and 100 characters';
  end if;

  insert into public.ff_households (name, created_by)
  values (trim(p_name), auth.uid())
  returning id into v_household_id;

  insert into public.ff_household_members (household_id, user_id, role)
  values (v_household_id, auth.uid(), 'owner');

  insert into public.ff_categories
    (household_id, kind, name_th, name_en, icon, created_by)
  values
    (v_household_id, 'income', 'เงินเดือน', 'Salary', 'briefcase', auth.uid()),
    (v_household_id, 'income', 'รายได้เสริม', 'Side income', 'trending-up', auth.uid()),
    (v_household_id, 'income', 'โบนัส', 'Bonus', 'gift', auth.uid()),
    (v_household_id, 'income', 'อื่น ๆ', 'Other income', 'wallet', auth.uid()),
    (v_household_id, 'expense', 'อาหาร', 'Food', 'utensils', auth.uid()),
    (v_household_id, 'expense', 'เดินทาง', 'Transport', 'car', auth.uid()),
    (v_household_id, 'expense', 'บ้านและสาธารณูปโภค', 'Home & utilities', 'house', auth.uid()),
    (v_household_id, 'expense', 'ช้อปปิ้ง', 'Shopping', 'shopping-bag', auth.uid()),
    (v_household_id, 'expense', 'สุขภาพ', 'Health', 'heart-pulse', auth.uid()),
    (v_household_id, 'expense', 'ครอบครัวและสัตว์เลี้ยง', 'Family & pets', 'users', auth.uid()),
    (v_household_id, 'expense', 'บันเทิง', 'Entertainment', 'clapperboard', auth.uid()),
    (v_household_id, 'expense', 'อื่น ๆ', 'Other expenses', 'ellipsis', auth.uid());

  return v_household_id;
end;
$$;

-- 11) RPC: create a one-time or limited-use invite code.
create or replace function public.ff_create_household_invite(
  p_household_id uuid,
  p_role text default 'member',
  p_max_uses integer default 1,
  p_expires_in_days integer default 7
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code uuid;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;
  if not public.ff_is_household_admin(p_household_id) then
    raise exception 'Only household admins can create invites';
  end if;
  if p_role not in ('admin', 'member') then
    raise exception 'Invalid invite role';
  end if;
  if p_max_uses not between 1 and 100 then
    raise exception 'Invite max uses must be between 1 and 100';
  end if;
  if p_expires_in_days not between 1 and 30 then
    raise exception 'Invite expiry must be between 1 and 30 days';
  end if;

  insert into public.ff_household_invites
    (household_id, role, max_uses, expires_at, created_by)
  values
    (p_household_id, p_role, p_max_uses, now() + make_interval(days => p_expires_in_days), auth.uid())
  returning invite_code into v_code;

  return v_code;
end;
$$;

-- 12) RPC: accept an invite code and join its household.
create or replace function public.ff_accept_household_invite(p_invite_code uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_invite public.ff_household_invites%rowtype;
  v_inserted integer;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  select *
    into v_invite
  from public.ff_household_invites
  where invite_code = p_invite_code
  for update;

  if not found then
    raise exception 'Invite code not found';
  end if;
  if v_invite.expires_at <= now() then
    raise exception 'Invite code has expired';
  end if;
  if v_invite.uses >= v_invite.max_uses then
    raise exception 'Invite code has reached its usage limit';
  end if;

  insert into public.ff_household_members (household_id, user_id, role)
  values (v_invite.household_id, auth.uid(), v_invite.role)
  on conflict (household_id, user_id) do nothing;

  get diagnostics v_inserted = row_count;

  if v_inserted > 0 then
    update public.ff_household_invites
    set uses = uses + 1
    where id = v_invite.id;
  end if;

  return v_invite.household_id;
end;
$$;

-- 13) Enable Row Level Security.
alter table public.ff_profiles enable row level security;
alter table public.ff_households enable row level security;
alter table public.ff_household_members enable row level security;
alter table public.ff_categories enable row level security;
alter table public.ff_transactions enable row level security;
alter table public.ff_budgets enable row level security;
alter table public.ff_household_invites enable row level security;

-- 14) Policies. Drop only this app's policy names to make this migration rerunnable.
drop policy if exists ff_profiles_select_self on public.ff_profiles;
create policy ff_profiles_select_self on public.ff_profiles
for select to authenticated
using (user_id = auth.uid());

drop policy if exists ff_profiles_update_self on public.ff_profiles;
create policy ff_profiles_update_self on public.ff_profiles
for update to authenticated
using (user_id = auth.uid())
with check (user_id = auth.uid());

drop policy if exists ff_households_select_member on public.ff_households;
create policy ff_households_select_member on public.ff_households
for select to authenticated
using (public.ff_is_household_member(id));

drop policy if exists ff_households_update_admin on public.ff_households;
create policy ff_households_update_admin on public.ff_households
for update to authenticated
using (public.ff_is_household_admin(id))
with check (public.ff_is_household_admin(id));

drop policy if exists ff_members_select_member on public.ff_household_members;
create policy ff_members_select_member on public.ff_household_members
for select to authenticated
using (public.ff_is_household_member(household_id));

drop policy if exists ff_categories_select_member on public.ff_categories;
create policy ff_categories_select_member on public.ff_categories
for select to authenticated
using (public.ff_is_household_member(household_id));

drop policy if exists ff_categories_insert_member on public.ff_categories;
create policy ff_categories_insert_member on public.ff_categories
for insert to authenticated
with check (public.ff_is_household_member(household_id) and created_by = auth.uid());

drop policy if exists ff_categories_update_member on public.ff_categories;
create policy ff_categories_update_member on public.ff_categories
for update to authenticated
using (public.ff_is_household_member(household_id))
with check (public.ff_is_household_member(household_id));

drop policy if exists ff_transactions_select_member on public.ff_transactions;
create policy ff_transactions_select_member on public.ff_transactions
for select to authenticated
using (public.ff_is_household_member(household_id));

drop policy if exists ff_transactions_insert_member on public.ff_transactions;
create policy ff_transactions_insert_member on public.ff_transactions
for insert to authenticated
with check (
  public.ff_is_household_member(household_id)
  and created_by = auth.uid()
  and (updated_by is null or updated_by = auth.uid())
);

drop policy if exists ff_transactions_update_member on public.ff_transactions;
create policy ff_transactions_update_member on public.ff_transactions
for update to authenticated
using (public.ff_is_household_member(household_id))
with check (
  public.ff_is_household_member(household_id)
  and (updated_by is null or updated_by = auth.uid())
);

drop policy if exists ff_budgets_select_member on public.ff_budgets;
create policy ff_budgets_select_member on public.ff_budgets
for select to authenticated
using (public.ff_is_household_member(household_id));

drop policy if exists ff_budgets_insert_member on public.ff_budgets;
create policy ff_budgets_insert_member on public.ff_budgets
for insert to authenticated
with check (public.ff_is_household_member(household_id) and created_by = auth.uid());

drop policy if exists ff_budgets_update_member on public.ff_budgets;
create policy ff_budgets_update_member on public.ff_budgets
for update to authenticated
using (public.ff_is_household_member(household_id))
with check (public.ff_is_household_member(household_id));

-- No direct policies for invite rows and no direct delete policies for financial history.
-- Invite creation/acceptance is only through the SECURITY DEFINER RPC functions.

-- 15) Grants for authenticated users. RLS still controls which rows they can access.
grant select, update on public.ff_profiles to authenticated;
grant select, update on public.ff_households to authenticated;
grant select on public.ff_household_members to authenticated;
grant select, insert, update on public.ff_categories to authenticated;
grant select, insert, update on public.ff_transactions to authenticated;
grant select, insert, update on public.ff_budgets to authenticated;
grant execute on function public.ff_is_household_member(uuid) to authenticated;
grant execute on function public.ff_is_household_admin(uuid) to authenticated;
grant execute on function public.ff_create_household(text) to authenticated;
grant execute on function public.ff_create_household_invite(uuid, text, integer, integer) to authenticated;
grant execute on function public.ff_accept_household_invite(uuid) to authenticated;

-- Keep helper trigger functions unavailable as public RPC endpoints.
revoke all on function public.ff_set_updated_at() from public;
revoke all on function public.ff_handle_new_user() from public;

commit;

-- 16) Verification query: expected tables are prefixed with ff_.
select table_name
from information_schema.tables
where table_schema = 'public'
  and table_name like 'ff_%'
order by table_name;
