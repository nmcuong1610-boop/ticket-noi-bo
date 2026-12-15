export const roles = {admin:'Quản trị viên',manager:'Quản lý nhóm',employee:'Nhân viên'};
export type Role = keyof typeof roles;
export const statuses = {waiting:'Chờ nhận',working:'Đang xử lý',done:'Hoàn tất'};
export type Status = keyof typeof statuses;
export type TicketScope = 'all'|'sent'|'queue'|'assigned';
export type Profile = {id:string; email:string; name:string; role:Role; department_id:string|null; active:boolean; employee_code:string|null};
export type AccountBanEvent = {id:number; account_id:string; actor_id:string; banned:boolean; reason:string|null; created_at:string};
export type Department = {id:string; name:string};
export const priorities = {low:'Thấp',medium:'Trung bình',high:'Cao'};
export type Priority = keyof typeof priorities;
export type Ticket = {id:number; title:string; description:string; department_id:string; creator_id:string; assignee_id:string|null; status:Status; priority:Priority; due_at:string; created_at:string; completed_at:string|null; result:string|null};
export type Event = {id:number; status:Status; created_at:string};
export type TicketComment = {id:string; author_name:string; body:string|null; image_path:string|null; created_at:string};
export type Notice = {id:number; ticket_id:number; read_at:string|null; created_at:string};
export type KpiRow = {handler_id:string; handler_name:string; due_count:number; approved_count:number; on_time_count:number};
export type PendingReview = {ticket_id:number; handler_name:string; submitted_at:string; locked_due_at:string|null; late_minutes:number|null};
export type TicketReview = {locked_due_at:string|null; submitted_at:string|null; approved_at:string|null; late_minutes:number|null; rejected_at:string|null; rejection_reason:string|null};
export const dateTime = new Intl.DateTimeFormat('vi-VN',{dateStyle:'short',timeStyle:'short',timeZone:'Asia/Ho_Chi_Minh'});
export const formatDate = (value:string) => dateTime.format(new Date(value));
export const monthOf = (value:string) => new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Ho_Chi_Minh',year:'numeric',month:'2-digit'}).format(new Date(value));
export function submissionTiming(minutes:number|null,lockedDueAt:string|null) {
  if (!lockedDueAt) return 'Thiếu căn cứ KPI';
  if (minutes===null) return 'Đúng hạn';
  if (minutes===0) return 'Trễ dưới 1 phút';
  const days = Math.floor(minutes/1440);
  const hours = Math.floor(minutes/60)%24;
  return 'Trễ '+[days>0 && days+' ngày',hours>0 && hours+' giờ',minutes%60+' phút'].filter(Boolean).join(' ');
}
