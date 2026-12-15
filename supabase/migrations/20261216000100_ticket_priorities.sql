begin;

alter table public.tickets add column priority text not null default 'medium'
  check (priority in ('low','medium','high'));

create function public.create_ticket(p_title text, p_description text, p_department uuid, p_due_at timestamptz, p_priority text) returns bigint
language plpgsql security definer set search_path = ''
as $$
declare ticket_id bigint;
begin
  if coalesce((private.actor()).role not in ('admin','employee'), true) then raise exception 'Bạn không có quyền tạo ticket.'; end if;
  if p_due_at is null or p_due_at <= clock_timestamp() then raise exception 'Hạn xử lý phải ở tương lai.'; end if;
  if p_priority is null or p_priority not in ('low','medium','high') then raise exception 'Mức ưu tiên không hợp lệ.'; end if;
  insert into public.tickets(title, description, department_id, creator_id, due_at, priority)
  values (trim(p_title), trim(p_description), p_department, auth.uid(), p_due_at, p_priority)
  returning id into ticket_id;
  insert into public.ticket_events(ticket_id, actor_id, status) values (ticket_id, auth.uid(), 'waiting');
  return ticket_id;
end;
$$;

create or replace function public.create_ticket(p_title text, p_description text, p_department uuid, p_due_at timestamptz) returns bigint
language sql security invoker set search_path = ''
as $$
  select public.create_ticket(p_title,p_description,p_department,p_due_at,'medium')
$$;

revoke all on function public.create_ticket(text,text,uuid,timestamptz,text) from public, anon, authenticated;
grant execute on function public.create_ticket(text,text,uuid,timestamptz,text) to authenticated;

commit;
