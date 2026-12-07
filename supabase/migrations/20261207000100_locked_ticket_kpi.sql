begin;

-- Keep claims and submissions consistent across backfill and trigger installation.
lock table public.tickets, public.ticket_events in share row exclusive mode;
lock table public.kpi_scores in access exclusive mode;

create table public.ticket_kpi_basis (
  ticket_id bigint primary key references public.tickets,
  claim_event_id bigint not null unique references public.ticket_events,
  handler_id uuid not null references public.profiles,
  department_id uuid not null references public.departments,
  due_at timestamptz not null,
  locked_at timestamptz not null,
  unique (ticket_id, claim_event_id)
);
create index ticket_kpi_basis_due on public.ticket_kpi_basis (due_at, department_id, handler_id);

alter table public.ticket_kpi_basis enable row level security;
revoke all on public.ticket_kpi_basis from public, anon, authenticated;

insert into public.ticket_kpi_basis(ticket_id,claim_event_id,handler_id,department_id,due_at,locked_at)
select t.id,e.id,t.assignee_id,t.department_id,t.due_at,e.created_at
from public.tickets t
join public.ticket_events e on e.ticket_id=t.id and e.status='working' and e.actor_id=t.assignee_id
where t.status in ('working','done') and e.created_at >= t.created_at
  and (t.completed_at is null or e.created_at <= t.completed_at);

alter table public.kpi_scores add column claim_event_id bigint;
alter table public.kpi_scores add constraint kpi_score_locked_claim
  foreign key (ticket_id,claim_event_id) references public.ticket_kpi_basis(ticket_id,claim_event_id);

update public.kpi_scores s set claim_event_id=b.claim_event_id
from public.ticket_kpi_basis b, public.tickets t
where s.ticket_id=b.ticket_id and t.id=b.ticket_id and s.handler_id=b.handler_id
  and s.department_id=b.department_id and s.completed_at=t.completed_at and s.completed_at>=b.locked_at;

create function private.lock_ticket_kpi_basis() returns trigger
language plpgsql security definer set search_path=''
as $$
begin
  insert into public.ticket_kpi_basis(ticket_id,claim_event_id,handler_id,department_id,due_at,locked_at)
  select t.id,new.id,t.assignee_id,t.department_id,t.due_at,clock_timestamp()
  from public.tickets t where t.id=new.ticket_id and t.assignee_id=new.actor_id and t.status='working';
  if not found then raise exception 'Không thể khóa căn cứ KPI cho ticket.'; end if;
  return new;
end;
$$;
revoke all on function private.lock_ticket_kpi_basis() from public, anon, authenticated;
create trigger lock_ticket_kpi_basis after insert on public.ticket_events
for each row when (new.status='working') execute function private.lock_ticket_kpi_basis();

create function private.link_result_to_locked_claim() returns trigger
language plpgsql security definer set search_path=''
as $$
begin
  select b.claim_event_id into new.claim_event_id from public.ticket_kpi_basis b
  where b.ticket_id=new.ticket_id and b.handler_id=new.handler_id
    and b.department_id=new.department_id and b.locked_at <= new.completed_at;
  return new;
end;
$$;
revoke all on function private.link_result_to_locked_claim() from public, anon, authenticated;
create trigger link_result_to_locked_claim before insert on public.kpi_scores
for each row execute function private.link_result_to_locked_claim();

create function public.ticket_kpi_report(p_month date)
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
      on p.active and p.role='handler' and (x.role='admin' or p.department_id=x.department_id)
    where statement_timestamp() < x.end_at
  )
  select p.id,p.name,coalesce(c.due_count,0),coalesce(c.approved_count,0),coalesce(c.on_time_count,0)
  from employees e join public.profiles p on p.id=e.id
  left join counts c on c.handler_id=e.id
$$;

create function public.pending_ticket_reviews()
returns table (ticket_id bigint, handler_name text, submitted_at timestamptz, locked_due_at timestamptz, late_minutes bigint)
language sql stable security definer set search_path=''
as $$
  select s.ticket_id,p.name,s.completed_at,b.due_at,
    case when s.completed_at>b.due_at then floor(extract(epoch from (s.completed_at-b.due_at))/60)::bigint end
  from private.actor() a
  join public.kpi_scores s on a.role='admin' or (a.role='manager' and a.department_id=s.department_id)
  join public.profiles p on p.id=s.handler_id
  left join public.ticket_kpi_basis b on b.ticket_id=s.ticket_id and b.claim_event_id=s.claim_event_id
  where s.approved_at is null
$$;

create function public.ticket_review_status(p_ticket bigint)
returns table (locked_due_at timestamptz, submitted_at timestamptz, approved_at timestamptz, late_minutes bigint)
language sql stable security definer set search_path=''
as $$
  select b.due_at,t.completed_at,s.approved_at,
    case when t.completed_at>b.due_at then floor(extract(epoch from (t.completed_at-b.due_at))/60)::bigint end
  from public.tickets t
  left join public.ticket_kpi_basis b on b.ticket_id=t.id
  left join public.kpi_scores s on s.ticket_id=t.id and s.completed_at=t.completed_at
  where t.id=p_ticket and private.can_access_ticket(t,(select private.actor()))
$$;

revoke all on function public.ticket_kpi_report(date), public.pending_ticket_reviews(),
  public.ticket_review_status(bigint) from public, anon, authenticated;
grant execute on function public.ticket_kpi_report(date), public.pending_ticket_reviews(),
  public.ticket_review_status(bigint) to authenticated;

commit;
