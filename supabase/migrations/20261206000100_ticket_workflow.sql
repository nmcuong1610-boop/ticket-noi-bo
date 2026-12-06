create type public.app_role as enum ('admin', 'manager', 'requester', 'handler');
create type public.ticket_status as enum ('waiting', 'working', 'done');

create table public.departments (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 1 and 100)
);
create unique index department_name_unique on public.departments (lower(trim(name)));

create table public.profiles (
  id uuid primary key references auth.users(id),
  email text not null unique,
  name text not null check (char_length(trim(name)) between 1 and 100),
  role public.app_role not null,
  department_id uuid references public.departments,
  active boolean not null default true,
  check ((role in ('manager','handler')) = (department_id is not null))
);

create table public.tickets (
  id bigint generated always as identity primary key,
  title text not null check (char_length(trim(title)) between 1 and 160),
  description text not null check (char_length(trim(description)) between 1 and 10000),
  department_id uuid not null references public.departments,
  creator_id uuid not null references public.profiles,
  assignee_id uuid references public.profiles,
  status public.ticket_status not null default 'waiting',
  created_at timestamptz not null default now(),
  due_at timestamptz not null check (due_at > created_at),
  completed_at timestamptz,
  result text check (char_length(trim(result)) between 1 and 10000),
  check ((status = 'waiting') = (assignee_id is null)),
  check ((status = 'done') = (completed_at is not null)),
  check ((status = 'done') = (result is not null))
);
create index tickets_requester on public.tickets (creator_id, id desc);
create index tickets_department on public.tickets (department_id, status, id desc);
create index tickets_assignee on public.tickets (assignee_id, id desc);

create table public.ticket_events (
  id bigint generated always as identity primary key,
  ticket_id bigint not null references public.tickets,
  actor_id uuid not null references public.profiles,
  status public.ticket_status not null,
  created_at timestamptz not null default now(),
  unique (ticket_id, status)
);
create table public.notifications (
  id bigint generated always as identity primary key,
  ticket_id bigint not null unique references public.tickets,
  recipient_id uuid not null references public.profiles,
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index notifications_recipient on public.notifications (recipient_id, id desc);
create table public.kpi_scores (
  ticket_id bigint primary key references public.tickets,
  handler_id uuid not null references public.profiles,
  department_id uuid not null references public.departments,
  completed_at timestamptz not null,
  points integer not null check (points in (5, 10)),
  approved_at timestamptz,
  approved_by uuid references public.profiles,
  check ((approved_at is null) = (approved_by is null))
);
create index kpi_department_month on public.kpi_scores (department_id, completed_at);

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create function private.actor() returns public.profiles
language sql stable security definer set search_path = ''
as $$ select p from public.profiles p where p.id = auth.uid() and p.active $$;
revoke all on function private.actor() from public, anon;
grant execute on function private.actor() to authenticated;

alter table public.departments enable row level security;
alter table public.profiles enable row level security;
alter table public.tickets enable row level security;
alter table public.ticket_events enable row level security;
alter table public.notifications enable row level security;
alter table public.kpi_scores enable row level security;

revoke all on public.departments, public.profiles, public.tickets, public.ticket_events, public.notifications, public.kpi_scores from anon, authenticated;
grant select on public.departments, public.profiles, public.tickets, public.ticket_events, public.notifications, public.kpi_scores to authenticated;

create policy departments_read on public.departments for select to authenticated
using ((select (private.actor()).id) is not null);
create policy profiles_read on public.profiles for select to authenticated
using (id = (select auth.uid()) or (select (private.actor()).role) = 'admin'
  or ((select (private.actor()).role) = 'manager' and department_id = (select (private.actor()).department_id))
  or ((select (private.actor()).role) = 'manager' and exists (
    select 1 from public.kpi_scores s where s.handler_id = profiles.id
  )));
create policy tickets_read on public.tickets for select to authenticated
using (
  ((select (private.actor()).role) = 'requester' and creator_id = (select auth.uid()))
  or ((select (private.actor()).role) = 'manager' and department_id = (select (private.actor()).department_id))
  or ((select (private.actor()).role) = 'handler'
    and department_id = (select (private.actor()).department_id)
    and (status = 'waiting' or assignee_id = (select auth.uid())))
);
create policy events_read on public.ticket_events for select to authenticated
using (exists (select 1 from public.tickets t where t.id = ticket_id));
create policy notifications_read on public.notifications for select to authenticated
using ((select (private.actor()).role) = 'requester' and recipient_id = (select auth.uid()));
create policy scores_read on public.kpi_scores for select to authenticated
using ((select (private.actor()).role) = 'manager' and department_id = (select (private.actor()).department_id));

create table private.account_invites (
  email text primary key,
  token uuid not null default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 1 and 100),
  role public.app_role not null,
  department_id uuid references public.departments,
  expires_at timestamptz not null default now() + interval '5 minutes',
  check ((role in ('manager','handler')) = (department_id is not null))
);

create function public.prepare_account_invite(p_email text, p_name text, p_role public.app_role, p_department uuid) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare invite_token uuid;
begin
  if (private.actor()).role is distinct from 'admin' then raise exception 'Bạn không có quyền quản trị.'; end if;
  if exists (select 1 from auth.users u where lower(u.email) = p_email) then
    raise exception 'Email này đã có tài khoản.';
  end if;
  insert into private.account_invites (email, name, role, department_id)
    values (p_email, p_name, p_role, p_department)
    on conflict (email) do update set token = excluded.token, name = excluded.name,
      role = excluded.role, department_id = excluded.department_id, expires_at = excluded.expires_at
      where private.account_invites.expires_at <= now()
    returning token into invite_token;
  if not found then raise exception 'Lời mời này đang được gửi. Hãy thử lại sau.'; end if;
  return invite_token;
end;
$$;

create function public.cancel_account_invite(p_email text, p_token uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if (private.actor()).role is distinct from 'admin' then raise exception 'Bạn không có quyền quản trị.'; end if;
  delete from private.account_invites where email = p_email and token = p_token;
end;
$$;

-- Auth records invited_at when it issues the invitation, after inserting the user.
-- The role comes from the admin reservation, never from Auth user metadata.
create function private.profile_from_invite() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare invitation private.account_invites;
begin
  if new.invited_at is not null and new.raw_user_meta_data ? 'ticket_invite' then
    delete from private.account_invites i
      where i.email = lower(new.email) and i.token::text = new.raw_user_meta_data->>'ticket_invite'
        and i.expires_at > now()
      returning * into invitation;
    if not found then raise exception 'Lời mời không hợp lệ hoặc đã hết hạn.'; end if;
    insert into public.profiles (id, email, name, role, department_id)
      values (new.id, new.email, invitation.name, invitation.role, invitation.department_id);
  end if;
  return new;
end;
$$;
revoke all on function private.profile_from_invite() from public;
create trigger ticket_profile_from_invite after insert or update of invited_at on auth.users
for each row execute function private.profile_from_invite();

create function public.create_department(p_name text) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if (private.actor()).role is distinct from 'admin' then raise exception 'Bạn không có quyền quản trị.'; end if;
  insert into public.departments(name) values (trim(p_name));
end;
$$;

create function public.configure_account(p_id uuid, p_role public.app_role, p_department uuid, p_active boolean) returns void
language plpgsql security definer set search_path = ''
as $$
declare account public.profiles;
begin
  if (private.actor()).role is distinct from 'admin' then raise exception 'Bạn không có quyền quản trị.'; end if;
  if p_id = auth.uid() then raise exception 'Không thể thay đổi quyền hoặc khóa tài khoản của chính mình.'; end if;
  select * into account from public.profiles where id = p_id for update;
  if not found then raise exception 'Không tìm thấy tài khoản.'; end if;
  if (p_role is distinct from account.role or p_department is distinct from account.department_id)
    and exists (select 1 from public.tickets where assignee_id = p_id and status = 'working') then
    raise exception 'Tài khoản còn ticket đang xử lý. Cần hoàn tất ticket trước khi đổi quyền hoặc đổi phòng.';
  end if;
  update public.profiles set role = p_role, department_id = p_department, active = p_active where id = p_id;
end;
$$;

create function public.create_ticket(p_title text, p_description text, p_department uuid, p_due_at timestamptz) returns bigint
language plpgsql security definer set search_path = ''
as $$
declare ticket_id bigint;
begin
  if (private.actor()).role is distinct from 'requester' then raise exception 'Bạn không có quyền tạo ticket.'; end if;
  if p_due_at is null or p_due_at <= clock_timestamp() then raise exception 'Hạn xử lý phải ở tương lai.'; end if;
  insert into public.tickets(title, description, department_id, creator_id, due_at)
  values (trim(p_title), trim(p_description), p_department, auth.uid(), p_due_at)
  returning id into ticket_id;
  insert into public.ticket_events(ticket_id, actor_id, status) values (ticket_id, auth.uid(), 'waiting');
  return ticket_id;
end;
$$;

create function public.claim_ticket(p_id bigint) returns void
language plpgsql security definer set search_path = ''
as $$
declare actor public.profiles;
begin
  select * into actor from public.profiles where id = auth.uid() and active for update;
  if actor.role is distinct from 'handler' then raise exception 'Bạn không có quyền nhận ticket.'; end if;
  update public.tickets set status = 'working', assignee_id = actor.id
    where id = p_id and department_id = actor.department_id and status = 'waiting';
  if not found then raise exception 'Ticket đã được nhận hoặc không còn trong hàng chờ của bạn.'; end if;
  insert into public.ticket_events(ticket_id, actor_id, status) values (p_id, actor.id, 'working');
end;
$$;

create function public.complete_ticket(p_id bigint, p_result text) returns void
language plpgsql security definer set search_path = ''
as $$
declare t public.tickets; actor public.profiles;
begin
  select * into actor from public.profiles where id = auth.uid() and active for update;
  if actor.role is distinct from 'handler' then raise exception 'Bạn không có quyền hoàn tất ticket.'; end if;
  select * into t from public.tickets where id = p_id and assignee_id = actor.id and department_id = actor.department_id for update;
  if not found or t.status = 'waiting' then raise exception 'Ticket này chưa được giao cho bạn.'; end if;
  if t.status = 'done' then return; end if;
  if p_result is null or char_length(trim(p_result)) not between 1 and 10000 then
    raise exception 'Nhập kết quả xử lý từ 1 đến 10.000 ký tự.';
  end if;
  update public.tickets set status = 'done', completed_at = clock_timestamp(), result = trim(p_result)
    where id = p_id returning * into t;
  insert into public.ticket_events(ticket_id, actor_id, status) values (t.id, actor.id, 'done');
  insert into public.notifications(ticket_id, recipient_id) values (t.id, t.creator_id);
  insert into public.kpi_scores(ticket_id, handler_id, department_id, completed_at, points)
    values (t.id, actor.id, t.department_id, t.completed_at, case when t.completed_at <= t.due_at then 10 else 5 end);
end;
$$;

create function public.approve_score(p_id bigint) returns void
language plpgsql security definer set search_path = ''
as $$
declare actor public.profiles := private.actor();
begin
  if actor.role is distinct from 'manager' then raise exception 'Bạn không có quyền duyệt KPI.'; end if;
  update public.kpi_scores set approved_at = clock_timestamp(), approved_by = actor.id
    where ticket_id = p_id and department_id = actor.department_id and approved_at is null;
  if not found and not exists (select 1 from public.kpi_scores where ticket_id = p_id and department_id = actor.department_id) then
    raise exception 'Không tìm thấy điểm KPI của phòng bạn.';
  end if;
end;
$$;

create function public.read_notification(p_id bigint) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if (private.actor()).role is distinct from 'requester' then raise exception 'Bạn không có quyền cập nhật thông báo.'; end if;
  update public.notifications set read_at = now()
    where id = p_id and recipient_id = auth.uid() and read_at is null;
end;
$$;

revoke all on function public.create_department(text), public.configure_account(uuid, public.app_role, uuid, boolean),
  public.prepare_account_invite(text, text, public.app_role, uuid), public.cancel_account_invite(text, uuid),
  public.create_ticket(text, text, uuid, timestamptz), public.claim_ticket(bigint), public.complete_ticket(bigint, text),
  public.approve_score(bigint), public.read_notification(bigint) from public, anon, authenticated;
grant execute on function public.create_department(text), public.configure_account(uuid, public.app_role, uuid, boolean),
  public.prepare_account_invite(text, text, public.app_role, uuid), public.cancel_account_invite(text, uuid),
  public.create_ticket(text, text, uuid, timestamptz), public.claim_ticket(bigint), public.complete_ticket(bigint, text),
  public.approve_score(bigint), public.read_notification(bigint) to authenticated;

alter publication supabase_realtime add table public.tickets, public.notifications, public.kpi_scores;
