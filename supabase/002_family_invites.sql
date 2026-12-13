-- JotDee (จดดี) / Family Finance
-- Migration 002: family members and invitations
--
-- Run ONCE in Supabase SQL Editor AFTER schema.sql (001).
-- It is additive and re-runnable: no table is dropped, no existing row is deleted,
-- and the original RPC functions from 001 keep working.
--
-- Adds:
--   * short, human-friendly invite codes (e.g. K7Q2M-9XPAB) next to the old UUID codes
--   * invite labels, revoke support
--   * RPCs: preview / accept / create / list / revoke invites
--   * RPCs: change member role, remove member, leave household, transfer ownership
--   * profile visibility between household members (same as profile_visibility_patch.sql)

begin;

-- 1) Columns on the existing invite table ------------------------------------
alter table public.ff_household_invites add column if not exists short_code text;
alter table public.ff_household_invites add column if not exists label text;
alter table public.ff_household_invites add column if not exists revoked_at timestamptz;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'ff_household_invites_label_len'
  ) then
    alter table public.ff_household_invites
      add constraint ff_household_invites_label_len
      check (label is null or char_length(label) <= 60);
  end if;
end $$;

-- 2) Invite code generator (CSPRNG-based: derived from gen_random_uuid) --------
-- Alphabet skips look-alikes (0/O, 1/I/L). 10 chars = 50 bits.
create or replace function public.ff_generate_invite_code()
returns text
language plpgsql
volatile
set search_path = public
as $$
declare
  v_alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; -- 31 chars
  v_bytes bytea := decode(replace(gen_random_uuid()::text, '-', ''), 'hex');
  v_out text := '';
  i int;
begin
  -- 31 does not divide 256, so reject the few biased bytes (>= 248) by re-drawing.
  for i in 0..9 loop
    declare
      b int := get_byte(v_bytes, i);
    begin
      while b >= 248 loop
        b := get_byte(decode(replace(gen_random_uuid()::text, '-', ''), 'hex'), 0);
      end loop;
      v_out := v_out || substr(v_alphabet, (b % 31) + 1, 1);
    end;
  end loop;
  return v_out;
end;
$$;

-- Backfill short codes for invites created before this migration.
do $$
declare
  r record;
begin
  for r in select id from public.ff_household_invites where short_code is null loop
    loop
      begin
        update public.ff_household_invites
           set short_code = public.ff_generate_invite_code()
         where id = r.id;
        exit;
      exception when unique_violation then
        null; -- extremely unlikely; draw again
      end;
    end loop;
  end loop;
end $$;

create unique index if not exists ff_household_invites_short_code_uidx
  on public.ff_household_invites (short_code);

-- New rows get a short code automatically (also covers the legacy RPC from 001).
create or replace function public.ff_invite_fill_short_code()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_tries int := 0;
begin
  if new.short_code is null then
    loop
      new.short_code := public.ff_generate_invite_code();
      exit when not exists (
        select 1 from public.ff_household_invites where short_code = new.short_code
      );
      v_tries := v_tries + 1;
      if v_tries > 10 then
        raise exception 'Could not generate a unique invite code';
      end if;
    end loop;
  end if;
  return new;
end;
$$;

drop trigger if exists ff_household_invites_fill_short_code on public.ff_household_invites;
create trigger ff_household_invites_fill_short_code
before insert on public.ff_household_invites
for each row execute function public.ff_invite_fill_short_code();

-- 3) Helpers -------------------------------------------------------------------
-- Accepts either a short code (any case, optional dash/spaces) or the old UUID code.
create or replace function public.ff_find_invite(p_code text, p_lock boolean default false)
returns public.ff_household_invites
language plpgsql
security definer
set search_path = public
as $$
declare
  v_raw text := trim(coalesce(p_code, ''));
  v_norm text;
  v_invite public.ff_household_invites%rowtype;
begin
  if v_raw = '' then
    return null;
  end if;

  if v_raw ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    if p_lock then
      select * into v_invite from public.ff_household_invites
       where invite_code = v_raw::uuid for update;
    else
      select * into v_invite from public.ff_household_invites
       where invite_code = v_raw::uuid;
    end if;
  else
    v_norm := upper(regexp_replace(v_raw, '[^A-Za-z0-9]', '', 'g'));
    if p_lock then
      select * into v_invite from public.ff_household_invites
       where short_code = v_norm for update;
    else
      select * into v_invite from public.ff_household_invites
       where short_code = v_norm;
    end if;
  end if;

  if not found then
    return null;
  end if;
  return v_invite;
end;
$$;

-- 4) Preview an invite before accepting it ---------------------------------------
-- Never raises for "bad" invites; returns a status the UI can explain nicely.
create or replace function public.ff_preview_invite(p_code text)
returns table (
  household_id uuid,
  household_name text,
  role text,
  expires_at timestamptz,
  member_count integer,
  inviter_name text,
  status text
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_invite public.ff_household_invites%rowtype;
  v_status text := 'valid';
  v_other uuid;
begin
  if auth.uid() is null then
    raise exception 'AUTH_REQUIRED';
  end if;

  v_invite := public.ff_find_invite(p_code, false);
  if v_invite.id is null then
    return query select null::uuid, null::text, null::text, null::timestamptz, 0, null::text, 'not_found'::text;
    return;
  end if;

  if v_invite.revoked_at is not null then
    v_status := 'revoked';
  elsif v_invite.expires_at <= now() then
    v_status := 'expired';
  elsif v_invite.uses >= v_invite.max_uses then
    v_status := 'used_up';
  end if;

  if exists (
    select 1 from public.ff_household_members m
    where m.household_id = v_invite.household_id and m.user_id = auth.uid()
  ) then
    v_status := 'already_member';
  elsif v_status = 'valid' then
    select m.household_id into v_other
      from public.ff_household_members m
     where m.user_id = auth.uid()
     limit 1;
    if v_other is not null then
      v_status := 'in_other_household';
    end if;
  end if;

  return query
  select
    h.id,
    h.name,
    v_invite.role,
    v_invite.expires_at,
    (select count(*)::int from public.ff_household_members mm where mm.household_id = h.id),
    (select p.display_name from public.ff_profiles p where p.user_id = v_invite.created_by),
    v_status
  from public.ff_households h
  where h.id = v_invite.household_id;
end;
$$;

-- 5) Accept an invite by code (short or UUID) --------------------------------------
-- The app supports one household per person, so joining a second one is refused.
create or replace function public.ff_accept_invite(p_code text)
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
    raise exception 'AUTH_REQUIRED';
  end if;

  v_invite := public.ff_find_invite(p_code, true);
  if v_invite.id is null then
    raise exception 'INVITE_NOT_FOUND';
  end if;

  -- Already a member of this household: nothing to do, don't consume a use.
  if exists (
    select 1 from public.ff_household_members m
    where m.household_id = v_invite.household_id and m.user_id = auth.uid()
  ) then
    return v_invite.household_id;
  end if;

  if v_invite.revoked_at is not null then
    raise exception 'INVITE_REVOKED';
  end if;
  if v_invite.expires_at <= now() then
    raise exception 'INVITE_EXPIRED';
  end if;
  if v_invite.uses >= v_invite.max_uses then
    raise exception 'INVITE_USED_UP';
  end if;
  if exists (
    select 1 from public.ff_household_members m where m.user_id = auth.uid()
  ) then
    raise exception 'ALREADY_IN_HOUSEHOLD';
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

-- The original UUID-based function from 001 now delegates here, so revoked invites
-- and the one-household rule are enforced no matter which function is called.
create or replace function public.ff_accept_household_invite(p_invite_code uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
begin
  return public.ff_accept_invite(p_invite_code::text);
end;
$$;

-- 6) Create an invite (owner/admin) ---------------------------------------------
create or replace function public.ff_create_invite(
  p_household_id uuid,
  p_role text default 'member',
  p_max_uses integer default 1,
  p_expires_in_days integer default 7,
  p_label text default null
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_short text;
  v_label text := nullif(trim(coalesce(p_label, '')), '');
begin
  if auth.uid() is null then
    raise exception 'AUTH_REQUIRED';
  end if;
  if not public.ff_is_household_admin(p_household_id) then
    raise exception 'FORBIDDEN';
  end if;
  if p_role not in ('admin', 'member') then
    raise exception 'INVALID_ROLE';
  end if;
  if p_max_uses not between 1 and 100 then
    raise exception 'INVALID_MAX_USES';
  end if;
  if p_expires_in_days not between 1 and 30 then
    raise exception 'INVALID_EXPIRY';
  end if;
  if v_label is not null and char_length(v_label) > 60 then
    raise exception 'INVALID_LABEL';
  end if;
  if (
    select count(*) from public.ff_household_invites i
     where i.household_id = p_household_id
       and i.revoked_at is null
       and i.expires_at > now()
       and i.uses < i.max_uses
  ) >= 20 then
    raise exception 'TOO_MANY_INVITES';
  end if;

  insert into public.ff_household_invites
    (household_id, role, max_uses, expires_at, created_by, label)
  values
    (p_household_id, p_role, p_max_uses, now() + make_interval(days => p_expires_in_days), auth.uid(), v_label)
  returning short_code into v_short;

  return v_short;
end;
$$;

-- 7) List active invites (owner/admin) --------------------------------------------
create or replace function public.ff_list_invites(p_household_id uuid)
returns table (
  id uuid,
  short_code text,
  role text,
  label text,
  max_uses integer,
  uses integer,
  expires_at timestamptz,
  created_at timestamptz,
  created_by_name text
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'AUTH_REQUIRED';
  end if;
  if not public.ff_is_household_admin(p_household_id) then
    raise exception 'FORBIDDEN';
  end if;

  return query
  select i.id, i.short_code, i.role, i.label, i.max_uses, i.uses, i.expires_at, i.created_at,
         (select p.display_name from public.ff_profiles p where p.user_id = i.created_by)
    from public.ff_household_invites i
   where i.household_id = p_household_id
     and i.revoked_at is null
     and i.expires_at > now()
     and i.uses < i.max_uses
   order by i.created_at desc;
end;
$$;

-- 8) Revoke an invite (owner/admin) -------------------------------------------------
create or replace function public.ff_revoke_invite(p_invite_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_household uuid;
begin
  if auth.uid() is null then
    raise exception 'AUTH_REQUIRED';
  end if;

  select i.household_id into v_household
    from public.ff_household_invites i where i.id = p_invite_id;
  if v_household is null then
    raise exception 'INVITE_NOT_FOUND';
  end if;
  if not public.ff_is_household_admin(v_household) then
    raise exception 'FORBIDDEN';
  end if;

  update public.ff_household_invites
     set revoked_at = now()
   where id = p_invite_id and revoked_at is null;
end;
$$;

-- 9) Member management ---------------------------------------------------------------
-- Change a member's role between admin and member. Only the owner can do this.
create or replace function public.ff_set_member_role(
  p_household_id uuid,
  p_user_id uuid,
  p_role text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller_role text;
  v_target_role text;
begin
  if auth.uid() is null then
    raise exception 'AUTH_REQUIRED';
  end if;
  if p_role not in ('admin', 'member') then
    raise exception 'INVALID_ROLE';
  end if;

  select m.role into v_caller_role from public.ff_household_members m
   where m.household_id = p_household_id and m.user_id = auth.uid();
  if v_caller_role is distinct from 'owner' then
    raise exception 'FORBIDDEN';
  end if;

  select m.role into v_target_role from public.ff_household_members m
   where m.household_id = p_household_id and m.user_id = p_user_id;
  if v_target_role is null then
    raise exception 'MEMBER_NOT_FOUND';
  end if;
  if v_target_role = 'owner' then
    raise exception 'CANNOT_CHANGE_OWNER';
  end if;

  update public.ff_household_members
     set role = p_role
   where household_id = p_household_id and user_id = p_user_id;
end;
$$;

-- Remove a member, or leave the household when p_user_id is the caller.
--   * the owner cannot be removed and cannot leave (transfer ownership first)
--   * the owner can remove anyone else; admins can remove plain members only
-- Financial history stays with the household.
create or replace function public.ff_remove_member(
  p_household_id uuid,
  p_user_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller_role text;
  v_target_role text;
begin
  if auth.uid() is null then
    raise exception 'AUTH_REQUIRED';
  end if;

  select m.role into v_caller_role from public.ff_household_members m
   where m.household_id = p_household_id and m.user_id = auth.uid();
  if v_caller_role is null then
    raise exception 'FORBIDDEN';
  end if;

  select m.role into v_target_role from public.ff_household_members m
   where m.household_id = p_household_id and m.user_id = p_user_id;
  if v_target_role is null then
    raise exception 'MEMBER_NOT_FOUND';
  end if;
  if v_target_role = 'owner' then
    raise exception 'OWNER_CANNOT_LEAVE';
  end if;

  if p_user_id <> auth.uid() then
    if v_caller_role = 'owner' then
      null;
    elsif v_caller_role = 'admin' and v_target_role = 'member' then
      null;
    else
      raise exception 'FORBIDDEN';
    end if;
  end if;

  delete from public.ff_household_members
   where household_id = p_household_id and user_id = p_user_id;
end;
$$;

-- Hand ownership to another member; the previous owner becomes an admin.
create or replace function public.ff_transfer_ownership(
  p_household_id uuid,
  p_user_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'AUTH_REQUIRED';
  end if;
  if p_user_id = auth.uid() then
    raise exception 'INVALID_TARGET';
  end if;
  if not exists (
    select 1 from public.ff_household_members m
     where m.household_id = p_household_id and m.user_id = auth.uid() and m.role = 'owner'
  ) then
    raise exception 'FORBIDDEN';
  end if;
  if not exists (
    select 1 from public.ff_household_members m
     where m.household_id = p_household_id and m.user_id = p_user_id
  ) then
    raise exception 'MEMBER_NOT_FOUND';
  end if;

  update public.ff_household_members set role = 'owner'
   where household_id = p_household_id and user_id = p_user_id;
  update public.ff_household_members set role = 'admin'
   where household_id = p_household_id and user_id = auth.uid();
end;
$$;

-- 10) Members of the same household can see each other's display name -----------------
-- (identical to profile_visibility_patch.sql; safe to run twice)
drop policy if exists ff_profiles_select_household_members on public.ff_profiles;
create policy ff_profiles_select_household_members
on public.ff_profiles
for select
to authenticated
using (
  exists (
    select 1
    from public.ff_household_members as viewer
    join public.ff_household_members as target
      on target.household_id = viewer.household_id
    where viewer.user_id = auth.uid()
      and target.user_id = ff_profiles.user_id
  )
);

-- 11) Grants. Helper functions are internal only. -------------------------------------
revoke all on function public.ff_generate_invite_code() from public, anon, authenticated;
revoke all on function public.ff_invite_fill_short_code() from public, anon, authenticated;
revoke all on function public.ff_find_invite(text, boolean) from public, anon, authenticated;

revoke all on function public.ff_preview_invite(text) from public, anon;
revoke all on function public.ff_accept_invite(text) from public, anon;
revoke all on function public.ff_create_invite(uuid, text, integer, integer, text) from public, anon;
revoke all on function public.ff_list_invites(uuid) from public, anon;
revoke all on function public.ff_revoke_invite(uuid) from public, anon;
revoke all on function public.ff_set_member_role(uuid, uuid, text) from public, anon;
revoke all on function public.ff_remove_member(uuid, uuid) from public, anon;
revoke all on function public.ff_transfer_ownership(uuid, uuid) from public, anon;

grant execute on function public.ff_preview_invite(text) to authenticated;
grant execute on function public.ff_accept_invite(text) to authenticated;
grant execute on function public.ff_create_invite(uuid, text, integer, integer, text) to authenticated;
grant execute on function public.ff_list_invites(uuid) to authenticated;
grant execute on function public.ff_revoke_invite(uuid) to authenticated;
grant execute on function public.ff_set_member_role(uuid, uuid, text) to authenticated;
grant execute on function public.ff_remove_member(uuid, uuid) to authenticated;
grant execute on function public.ff_transfer_ownership(uuid, uuid) to authenticated;

commit;

-- Verification: should list the new functions.
select routine_name
from information_schema.routines
where routine_schema = 'public'
  and routine_name in (
    'ff_preview_invite', 'ff_accept_invite', 'ff_create_invite', 'ff_list_invites',
    'ff_revoke_invite', 'ff_set_member_role', 'ff_remove_member', 'ff_transfer_ownership'
  )
order by routine_name;
