create table public.account_ban_events (
  id bigint generated always as identity primary key,
  account_id uuid not null references public.profiles,
  actor_id uuid not null references public.profiles,
  banned boolean not null,
  reason text,
  created_at timestamptz not null default clock_timestamp(),
  check (
    (banned and reason is not null and char_length(trim(reason)) between 1 and 500)
    or (not banned and reason is null)
  )
);

create index account_ban_events_account on public.account_ban_events (account_id, id desc);

alter table public.account_ban_events enable row level security;
revoke all on public.account_ban_events from public, anon, authenticated;
grant select on public.account_ban_events to authenticated;
create policy account_ban_events_admin_read on public.account_ban_events for select to authenticated
using ((select (private.actor()).role) = 'admin');

create function public.configure_account(p_id uuid, p_role public.app_role, p_department uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare account public.profiles;
begin
  if (private.actor()).role is distinct from 'admin' then raise exception 'Bạn không có quyền quản trị.'; end if;
  if p_id = auth.uid() then raise exception 'Không thể thay đổi quyền của chính mình.'; end if;
  select * into account from public.profiles where id = p_id for update;
  if not found then raise exception 'Không tìm thấy tài khoản.'; end if;
  if (p_role is distinct from account.role or p_department is distinct from account.department_id)
    and exists (select 1 from public.tickets where assignee_id = p_id and status = 'working') then
    raise exception 'Tài khoản còn ticket đang xử lý. Cần hoàn tất ticket trước khi đổi quyền hoặc đổi phòng.';
  end if;
  update public.profiles set role = p_role, department_id = p_department where id = p_id;
end;
$$;

-- Keep role edits from clients loaded before this migration working.
create or replace function public.configure_account(p_id uuid, p_role public.app_role, p_department uuid, p_active boolean) returns void
language plpgsql security definer set search_path = ''
as $$
declare account public.profiles;
begin
  if (private.actor()).role is distinct from 'admin' then raise exception 'Bạn không có quyền quản trị.'; end if;
  select * into account from public.profiles where id = p_id for update;
  if not found then raise exception 'Không tìm thấy tài khoản.'; end if;
  if p_active is distinct from account.active then
    raise exception 'Tải lại trang và dùng chức năng Cấm tài khoản hoặc Gỡ cấm.';
  end if;
  perform public.configure_account(p_id, p_role, p_department);
end;
$$;

create function public.set_account_banned(p_id uuid, p_banned boolean, p_reason text default null) returns void
language plpgsql security definer set search_path = ''
as $$
declare account public.profiles;
begin
  if (private.actor()).role is distinct from 'admin' then raise exception 'Bạn không có quyền quản trị.'; end if;
  if p_id = auth.uid() then raise exception 'Bạn không thể cấm hoặc gỡ cấm tài khoản của chính mình.'; end if;
  if p_banned is null then raise exception 'Trạng thái cấm không hợp lệ.'; end if;
  if p_banned and (p_reason is null or char_length(trim(p_reason)) not between 1 and 500) then
    raise exception 'Nhập lý do cấm từ 1 đến 500 ký tự.';
  end if;
  select * into account from public.profiles where id = p_id for update;
  if not found then raise exception 'Không tìm thấy tài khoản.'; end if;
  if account.active = (not p_banned) then return; end if;
  update public.profiles set active = not p_banned where id = p_id;
  insert into public.account_ban_events (account_id, actor_id, banned, reason)
    values (p_id, auth.uid(), p_banned, case when p_banned then trim(p_reason) end);
end;
$$;

revoke all on function public.configure_account(uuid, public.app_role, uuid),
  public.set_account_banned(uuid, boolean, text) from public, anon, authenticated;
grant execute on function public.configure_account(uuid, public.app_role, uuid),
  public.set_account_banned(uuid, boolean, text) to authenticated;

alter publication supabase_realtime add table public.profiles;
