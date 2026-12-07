begin;

create sequence private.employee_code_seq;

alter table public.profiles add column employee_code text;

create function private.assign_employee_code() returns trigger
language plpgsql security definer set search_path=''
as $$
declare serial_number text;
begin
  if tg_op='UPDATE' and old.employee_code is not null then
    new.employee_code := old.employee_code;
  elsif new.role='employee' then
    serial_number := nextval('private.employee_code_seq'::regclass)::text;
    new.employee_code := 'NV-' || lpad(serial_number,greatest(5,length(serial_number)),'0');
  else
    new.employee_code := null;
  end if;
  return new;
end;
$$;

revoke all on function private.assign_employee_code() from public, anon, authenticated;
create trigger assign_employee_code before insert or update of role, employee_code on public.profiles
for each row execute function private.assign_employee_code();

update public.profiles set employee_code=null where role='employee';

alter table public.profiles add constraint profiles_employee_code_unique unique (employee_code);
alter table public.profiles add constraint profiles_employee_code_required check (role<>'employee' or employee_code is not null);

commit;
