begin;

alter table public.kpi_scores
  add column rejected_at timestamptz,
  add column rejected_by uuid references public.profiles,
  add column rejection_reason text,
  add constraint kpi_single_review_outcome check (
    (rejected_at is null and rejected_by is null and rejection_reason is null)
    or (approved_at is null and rejected_at is not null and rejected_by is not null and
      rejection_reason is not null and char_length(btrim(rejection_reason,E' \t\r\n')) between 1 and 500)
  );

create or replace function public.approve_score(p_id bigint) returns void
language plpgsql security definer set search_path = ''
as $$
declare actor public.profiles := private.actor(); score public.kpi_scores;
begin
  if coalesce(actor.role not in ('admin','manager'), true) then raise exception 'Bạn không có quyền duyệt KPI.'; end if;
  select * into score from public.kpi_scores where ticket_id = p_id
    and (actor.role = 'admin' or department_id = actor.department_id) for update;
  if not found then raise exception 'Không tìm thấy điểm KPI bạn có quyền duyệt.'; end if;
  if score.rejected_at is not null then raise exception 'Kết quả này đã bị từ chối.'; end if;
  if score.approved_at is null then
    update public.kpi_scores set approved_at = clock_timestamp(), approved_by = actor.id where ticket_id = p_id;
  end if;
end;
$$;

create function public.reject_score(p_id bigint, p_reason text) returns void
language plpgsql security definer set search_path = ''
as $$
declare actor public.profiles := private.actor(); score public.kpi_scores; reason text := btrim(p_reason,E' \t\r\n');
begin
  if coalesce(actor.role not in ('admin','manager'), true) then raise exception 'Bạn không có quyền từ chối kết quả KPI.'; end if;
  if reason is null or char_length(reason) not between 1 and 500 then
    raise exception 'Nhập lý do từ chối từ 1 đến 500 ký tự.';
  end if;
  select * into score from public.kpi_scores where ticket_id = p_id
    and (actor.role = 'admin' or department_id = actor.department_id) for update;
  if not found then raise exception 'Không tìm thấy kết quả KPI bạn có quyền từ chối.'; end if;
  if score.approved_at is not null then raise exception 'Kết quả này đã được duyệt.'; end if;
  if score.rejected_at is null then
    update public.kpi_scores set rejected_at = clock_timestamp(), rejected_by = actor.id, rejection_reason = reason
      where ticket_id = p_id;
  end if;
end;
$$;

create or replace function public.pending_ticket_reviews()
returns table (ticket_id bigint, handler_name text, submitted_at timestamptz, locked_due_at timestamptz, late_minutes bigint)
language sql stable security definer set search_path=''
as $$
  select s.ticket_id,p.name,s.completed_at,b.due_at,
    case when s.completed_at>b.due_at then floor(extract(epoch from (s.completed_at-b.due_at))/60)::bigint end
  from private.actor() a
  join public.kpi_scores s on a.role='admin' or (a.role='manager' and a.department_id=s.department_id)
  join public.profiles p on p.id=s.handler_id
  left join public.ticket_kpi_basis b on b.ticket_id=s.ticket_id and b.claim_event_id=s.claim_event_id
  where s.approved_at is null and s.rejected_at is null
$$;

drop function public.ticket_review_status(bigint);
create function public.ticket_review_status(p_ticket bigint)
returns table (locked_due_at timestamptz, submitted_at timestamptz, approved_at timestamptz, late_minutes bigint,
  rejected_at timestamptz, rejection_reason text)
language sql stable security definer set search_path=''
as $$
  select b.due_at,t.completed_at,s.approved_at,
    case when t.completed_at>b.due_at then floor(extract(epoch from (t.completed_at-b.due_at))/60)::bigint end,
    s.rejected_at,s.rejection_reason
  from public.tickets t
  left join public.ticket_kpi_basis b on b.ticket_id=t.id
  left join public.kpi_scores s on s.ticket_id=t.id and s.completed_at=t.completed_at
  where t.id=p_ticket and private.can_access_ticket(t,(select private.actor()))
$$;

revoke all on function public.reject_score(bigint,text), public.ticket_review_status(bigint) from public, anon, authenticated;
grant execute on function public.reject_score(bigint,text), public.ticket_review_status(bigint) to authenticated;

commit;
