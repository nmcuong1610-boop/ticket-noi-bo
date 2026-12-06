create function private.can_access_ticket(t public.tickets, actor public.profiles) returns boolean
language sql immutable set search_path = ''
as $$
  select coalesce(
    actor.role = 'admin'
    or (actor.role = 'requester' and t.creator_id = actor.id)
    or (actor.role = 'manager' and t.department_id = actor.department_id)
    or (actor.role = 'handler' and t.department_id = actor.department_id
      and (t.status = 'waiting' or t.assignee_id = actor.id)),
    false
  )
$$;
revoke all on function private.can_access_ticket(public.tickets, public.profiles) from public, anon;
grant execute on function private.can_access_ticket(public.tickets, public.profiles) to authenticated;

alter policy tickets_read on public.tickets
using (private.can_access_ticket(tickets, (select private.actor())));
alter policy notifications_read on public.notifications
using ((select (private.actor()).role) in ('admin','requester') and recipient_id = (select auth.uid()));
alter policy scores_read on public.kpi_scores
using ((select (private.actor()).role) = 'admin'
  or ((select (private.actor()).role) = 'manager' and department_id = (select (private.actor()).department_id)));

create or replace function public.create_ticket(p_title text, p_description text, p_department uuid, p_due_at timestamptz) returns bigint
language plpgsql security definer set search_path = ''
as $$
declare ticket_id bigint;
begin
  if coalesce((private.actor()).role not in ('admin','requester'), true) then raise exception 'Bạn không có quyền tạo ticket.'; end if;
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
  if coalesce(actor.role not in ('admin','handler'), true) then raise exception 'Bạn không có quyền nhận ticket.'; end if;
  update public.tickets set status = 'working', assignee_id = actor.id
    where id = p_id and status = 'waiting' and (actor.role = 'admin' or department_id = actor.department_id);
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
  if coalesce(actor.role not in ('admin','handler'), true) then raise exception 'Bạn không có quyền hoàn tất ticket.'; end if;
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

create or replace function public.approve_score(p_id bigint) returns void
language plpgsql security definer set search_path = ''
as $$
declare actor public.profiles := private.actor();
begin
  if coalesce(actor.role not in ('admin','manager'), true) then raise exception 'Bạn không có quyền duyệt KPI.'; end if;
  update public.kpi_scores set approved_at = clock_timestamp(), approved_by = actor.id
    where ticket_id = p_id and (actor.role = 'admin' or department_id = actor.department_id) and approved_at is null;
  if not found and not exists (select 1 from public.kpi_scores
    where ticket_id = p_id and (actor.role = 'admin' or department_id = actor.department_id)) then
    raise exception 'Không tìm thấy điểm KPI bạn có quyền duyệt.';
  end if;
end;
$$;

create or replace function public.read_notification(p_id bigint) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if coalesce((private.actor()).role not in ('admin','requester'), true) then raise exception 'Bạn không có quyền cập nhật thông báo.'; end if;
  update public.notifications set read_at = now()
    where id = p_id and recipient_id = auth.uid() and read_at is null;
end;
$$;

create table public.ticket_comments (
  id uuid primary key,
  ticket_id bigint not null references public.tickets,
  author_id uuid not null references public.profiles,
  author_name text not null,
  body text check (char_length(trim(body)) between 1 and 4000),
  image_path text unique,
  created_at timestamptz not null default clock_timestamp(),
  check (body is not null or image_path is not null)
);
create index ticket_comments_timeline on public.ticket_comments (ticket_id, created_at, id);
alter table public.ticket_comments enable row level security;
revoke all on public.ticket_comments from public, anon, authenticated;
grant select on public.ticket_comments to authenticated;
create policy ticket_comments_read on public.ticket_comments for select to authenticated
using (exists (select 1 from public.tickets t where t.id = ticket_id));
alter publication supabase_realtime add table public.ticket_comments;

insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('ticket-images','ticket-images',false,3145728,array['image/jpeg','image/png','image/webp']);

create policy ticket_images_insert on storage.objects for insert to authenticated
with check (
  bucket_id = 'ticket-images'
  and name ~ '^[1-9][0-9]{0,15}/[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png|webp)$'
  and split_part(name,'/',2) = (select auth.uid())::text
  and exists (select 1 from public.tickets t where t.id = case
    when split_part(name,'/',1) ~ '^[1-9][0-9]{0,15}$' then split_part(name,'/',1)::bigint end)
);
create policy ticket_images_read on storage.objects for select to authenticated
using (
  bucket_id = 'ticket-images' and (
    exists (select 1 from public.ticket_comments c where c.image_path = name)
    or (owner_id = (select auth.uid())::text and split_part(name,'/',2) = owner_id
      and (select (private.actor()).id) is not null)
  )
);
-- Check attachment state even if the uploader has lost ticket access.
create function private.ticket_image_is_unattached(p_path text) returns boolean
language sql stable security definer set search_path = ''
as $$ select not exists (select 1 from public.ticket_comments where image_path = p_path) $$;
revoke all on function private.ticket_image_is_unattached(text) from public, anon;
grant execute on function private.ticket_image_is_unattached(text) to authenticated;

create policy ticket_images_cleanup on storage.objects for delete to authenticated
using (
  bucket_id = 'ticket-images' and owner_id = (select auth.uid())::text
  and (select (private.actor()).id) is not null
  and private.ticket_image_is_unattached(name)
);

create function public.post_ticket_comment(p_ticket bigint, p_id uuid, p_body text, p_extension text default null)
returns void language plpgsql security definer set search_path = ''
as $$
declare actor public.profiles; t public.tickets; image text; body text := nullif(trim(p_body),'');
begin
  select * into actor from public.profiles where id = auth.uid() and active for share;
  if actor.id is null then raise exception 'Bạn không có quyền trao đổi trong ticket này.'; end if;
  select * into t from public.tickets where id = p_ticket for share;
  if not found or not private.can_access_ticket(t, actor) then raise exception 'Bạn không có quyền trao đổi trong ticket này.'; end if;
  if exists (select 1 from public.ticket_comments where id = p_id and ticket_id = p_ticket and author_id = actor.id) then return; end if;
  if p_extension is not null then
    if p_extension not in ('jpg','png','webp') then raise exception 'Định dạng ảnh không hợp lệ.'; end if;
    image := p_ticket::text || '/' || actor.id::text || '/' || p_id::text || '.' || p_extension;
    if not exists (select 1 from storage.objects where bucket_id = 'ticket-images' and name = image and owner_id = actor.id::text)
      then raise exception 'Không tìm thấy ảnh tải lên.'; end if;
  end if;
  if (body is null and image is null) or char_length(body) > 4000 then
    raise exception 'Nhập bình luận tối đa 4.000 ký tự hoặc đính kèm ảnh.';
  end if;
  insert into public.ticket_comments (id,ticket_id,author_id,author_name,body,image_path)
    values (p_id,p_ticket,actor.id,actor.name,body,image)
    on conflict (id) do nothing;
  if not found and not exists (select 1 from public.ticket_comments where id = p_id and ticket_id = p_ticket and author_id = actor.id)
    then raise exception 'Mã bình luận đã được sử dụng.'; end if;
end;
$$;
revoke all on function public.post_ticket_comment(bigint,uuid,text,text) from public, anon, authenticated;
grant execute on function public.post_ticket_comment(bigint,uuid,text,text) to authenticated;
