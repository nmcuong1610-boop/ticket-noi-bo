begin;

alter type public.app_role rename value 'handler' to 'employee';

alter table public.profiles drop constraint profiles_check;
alter table private.account_invites drop constraint account_invites_check;

-- Existing requesters keep access and can receive work after an admin assigns their department.
update public.profiles set role='employee' where role='requester';
update private.account_invites set role='employee' where role='requester';

alter table public.profiles add constraint profiles_role_department_check check (
  (role='admin' and department_id is null)
  or (role='manager' and department_id is not null)
  or role='employee'
);
alter table private.account_invites add constraint account_invites_role_department_check check (
  (role='admin' and department_id is null)
  or (role='manager' and department_id is not null)
  or role='employee'
);

create or replace function private.can_access_ticket(t public.tickets, actor public.profiles) returns boolean
language sql immutable set search_path = ''
as $$
  select coalesce(
    actor.role = 'admin'
    or (actor.role = 'employee' and t.creator_id = actor.id)
    or (actor.role = 'manager' and t.department_id = actor.department_id)
    or (actor.role = 'employee' and t.department_id = actor.department_id
      and (t.status = 'waiting' or t.assignee_id = actor.id)),
    false
  )
$$;

alter policy notifications_read on public.notifications
using ((select (private.actor()).role) in ('admin','employee') and recipient_id = (select auth.uid()));

create or replace function public.prepare_account_invite(p_email text, p_name text, p_role public.app_role, p_department uuid) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare invite_token uuid;
begin
  if (private.actor()).role is distinct from 'admin' then raise exception 'Bạn không có quyền quản trị.'; end if;
  if p_role is null or p_role not in ('admin','manager','employee') then raise exception 'Vai trò không hợp lệ.'; end if;
  if p_role in ('manager','employee') and p_department is null then raise exception 'Hãy chọn phòng ban cho tài khoản.'; end if;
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

create or replace function public.configure_account(p_id uuid, p_role public.app_role, p_department uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare account public.profiles;
begin
  if (private.actor()).role is distinct from 'admin' then raise exception 'Bạn không có quyền quản trị.'; end if;
  if p_role is null or p_role not in ('admin','manager','employee') then raise exception 'Vai trò không hợp lệ.'; end if;
  if p_role in ('manager','employee') and p_department is null then raise exception 'Hãy chọn phòng ban cho tài khoản.'; end if;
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

create or replace function public.create_ticket(p_title text, p_description text, p_department uuid, p_due_at timestamptz) returns bigint
language plpgsql security definer set search_path = ''
as $$
declare ticket_id bigint;
begin
  if coalesce((private.actor()).role not in ('admin','employee'), true) then raise exception 'Bạn không có quyền tạo ticket.'; end if;
  if p_due_at is null or p_due_at <= clock_timestamp() then raise exception 'Hạn xử lý phải ở tương lai.'; end if;
  insert into public.tickets(title, description, department_id, creator_id, due_at)
  values (trim(p_title), trim(p_description), p_department, auth.uid(), p_due_at)
  returning id into ticket_id;
  insert into public.ticket_events(ticket_id, actor_id, status) values (ticket_id, auth.uid(), 'waiting');
  return ticket_id;
end;
$$;

create or replace function public.claim_ticket(p_id bigint) returns void
language plpgsql security definer set search_path = ''
as $$
declare actor public.profiles;
begin
  select * into actor from public.profiles where id = auth.uid() and active for update;
  if coalesce(actor.role not in ('admin','employee'), true) then raise exception 'Bạn không có quyền nhận ticket.'; end if;
  update public.tickets set status = 'working', assignee_id = actor.id
    where id = p_id and status = 'waiting' and (actor.role = 'admin' or (department_id = actor.department_id and creator_id <> actor.id));
  if not found then raise exception 'Ticket đã được nhận hoặc không còn trong hàng chờ của bạn.'; end if;
  insert into public.ticket_events(ticket_id, actor_id, status) values (p_id, actor.id, 'working');
end;
$$;

create or replace function public.complete_ticket(p_id bigint, p_result text) returns void
language plpgsql security definer set search_path = ''
as $$
declare t public.tickets; actor public.profiles;
begin
  select * into actor from public.profiles where id = auth.uid() and active for update;
  if coalesce(actor.role not in ('admin','employee'), true) then raise exception 'Bạn không có quyền hoàn tất ticket.'; end if;
  select * into t from public.tickets where id = p_id
    and (actor.role = 'admin' or (assignee_id = actor.id and department_id = actor.department_id)) for update;
  if not found or t.status = 'waiting' then raise exception 'Ticket này chưa được nhận xử lý.'; end if;
  if t.status = 'done' then return; end if;
  if p_result is null or char_length(trim(p_result)) not between 1 and 10000 then
    raise exception 'Nhập kết quả xử lý từ 1 đến 10.000 ký tự.';
  end if;
  update public.tickets set status = 'done', completed_at = clock_timestamp(), result = trim(p_result)
    where id = p_id returning * into t;
  insert into public.ticket_events(ticket_id, actor_id, status) values (t.id, actor.id, 'done');
  insert into public.notifications(ticket_id, recipient_id) values (t.id, t.creator_id);
  insert into public.kpi_scores(ticket_id, handler_id, department_id, completed_at, points)
    values (t.id, t.assignee_id, t.department_id, t.completed_at, case when t.completed_at <= t.due_at then 10 else 5 end);
end;
$$;

create or replace function public.read_notification(p_id bigint) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if coalesce((private.actor()).role not in ('admin','employee'), true) then raise exception 'Bạn không có quyền cập nhật thông báo.'; end if;
  update public.notifications set read_at = now()
    where id = p_id and recipient_id = auth.uid() and read_at is null;
end;
$$;

create or replace function public.ticket_kpi_report(p_month date)
returns table (handler_id uuid, handler_name text, due_count bigint, approved_count bigint, on_time_count bigint)
language sql stable security definer set search_path=''
as $$
  with scope as (
    select a.role,a.department_id,
      p_month::timestamp at time zone 'Asia/Ho_Chi_Minh' as start_at,
      (p_month + interval '1 month') at time zone 'Asia/Ho_Chi_Minh' as end_at
    from private.actor() a
    where a.role in ('admin','manager') and extract(day from p_month)=1
      and p_month <= (now() at time zone 'Asia/Ho_Chi_Minh')::date
  ),
  counts as (
    select b.handler_id, count(*) as due_count, count(s.ticket_id) as approved_count,
      count(s.ticket_id) filter (where s.completed_at <= b.due_at) as on_time_count
    from scope x
    join public.ticket_kpi_basis b on b.due_at >= x.start_at and b.due_at < x.end_at
      and b.locked_at < least(x.end_at,statement_timestamp())
      and (x.role='admin' or x.department_id=b.department_id)
    left join public.kpi_scores s on s.ticket_id=b.ticket_id and s.claim_event_id=b.claim_event_id
      and s.handler_id=b.handler_id and s.department_id=b.department_id
      and s.approved_at >= s.completed_at and s.approved_at < least(x.end_at,statement_timestamp())
    group by b.handler_id
  ),
  employees as (
    select c.handler_id as id from counts c
    union
    select p.id from scope x join public.profiles p
      on p.active and p.role='employee' and p.department_id is not null and (x.role='admin' or p.department_id=x.department_id)
    where statement_timestamp() < x.end_at
  )
  select p.id,p.name,coalesce(c.due_count,0),coalesce(c.approved_count,0),coalesce(c.on_time_count,0)
  from employees e join public.profiles p on p.id=e.id
  left join counts c on c.handler_id=e.id
$$;

commit;
