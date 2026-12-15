import {Accounts,Departments,Detail,Kpi,NewTicket,Notifications,Shell,TicketList} from './ui';
import {monthOf,roles,type Department,type Profile,type Role,type Ticket,type TicketScope} from '../lib/model';

type Search = Record<string,string|string[]|undefined>;
const departments:Department[] = [{id:'it',name:'Công nghệ thông tin'},{id:'ops',name:'Hành chính'}];
const people:Record<Role,Profile> = {
  admin:{id:'admin',name:'Nguyễn Minh An',email:'an@example.test',role:'admin',department_id:null,active:true,employee_code:null},
  employee:{id:'employee',name:'Trần Hoàng Nam',email:'nam@example.test',role:'employee',department_id:'it',active:true,employee_code:'NV-00001'},
  manager:{id:'manager',name:'Lê Khánh Vy',email:'vy@example.test',role:'manager',department_id:'it',active:true,employee_code:null},
};

export function LocalPreview({params,role}:{params:Search;role:Role}) {
  const now = new Date().toISOString();
  const due = new Date(Date.now()+86400000).toISOString();
  const lateDue = new Date(Date.parse(now)-95*60000).toISOString();
  const profile = people[role];
  const common = {department_id:'it',creator_id:'colleague',priority:'medium' as const,due_at:due,created_at:now,description:'Kiểm tra yêu cầu, xử lý và cập nhật kết quả cho người gửi.'};
  const tickets:Ticket[] = [
    {...common,id:25,priority:'high',title:'Cấp quyền truy cập thư mục dự án',status:'waiting',assignee_id:null,completed_at:null,result:null},
    {...common,id:24,title:'Kiểm tra lỗi đăng nhập máy chấm công',status:'working',assignee_id:'employee',completed_at:null,result:null},
    {...common,id:23,due_at:lateDue,title:'Thiết lập máy tính cho nhân viên mới',status:'done',assignee_id:'employee',completed_at:now,result:'Đã cài đặt phần mềm và bàn giao máy tính cho nhân viên.'},
    {...common,id:22,department_id:'ops',creator_id:'employee',title:'Chuẩn bị thẻ ra vào',status:'done',assignee_id:'colleague',completed_at:now,result:'Đã bàn giao thẻ ra vào.'},
  ];
  let view = 'tickets';
  let content:React.ReactNode;
  const admin = role==='admin';
  const canRequest = admin || role==='employee';
  const visible = role==='manager' ? tickets.filter(t=>t.department_id===profile.department_id) : tickets;
  const ticket = visible.find(t=>String(t.id)===params.ticket);
  const notices = [{id:1,ticket_id:22,read_at:null,created_at:now}];
  const pending = {ticket_id:23,handler_name:people.employee.name,submitted_at:now,locked_due_at:lateDue,late_minutes:95};

  if (ticket) {
    view = 'detail';
    const trail = (['waiting','working','done'] as const).slice(0,['waiting','working','done'].indexOf(ticket.status)+1);
    const review = ticket.assignee_id ? {locked_due_at:ticket.due_at,submitted_at:ticket.completed_at,approved_at:ticket.id===22?now:null,late_minutes:ticket.id===23?95:null,rejected_at:null,rejection_reason:null} : null;
    content = <Detail key={ticket.id} ticket={ticket} department={departments.find(d=>d.id===ticket.department_id)?.name} events={trail.map((status,id)=>({id,status,created_at:now}))} profile={profile} review={review}/>;
  } else if (canRequest && params.view==='new') {
    view='new';
    content=<NewTicket departments={departments}/>;
  } else if (canRequest && params.view==='notifications') {
    view='notifications';
    content=<Notifications items={role==='employee'?notices:[]}/>;
  } else if ((admin || role==='manager') && params.view==='kpi') {
    view='kpi';
    content=<Kpi rows={[{handler_id:people.employee.id,handler_name:people.employee.name,due_count:2,approved_count:0,on_time_count:0}]}
      pending={[pending]} month={monthOf(now)} currentMonth={monthOf(now)}/>;
  } else if (admin && params.view!=='tickets' && typeof params.status!=='string') {
    view = params.view==='departments'?'departments':'accounts';
    content = view==='departments' ? <Departments items={departments}/> : <Accounts items={Object.values(people)} departments={departments} profile={profile}/>;
  } else {
    const status = ['waiting','working','done'].find(s=>s===params.status) ?? 'all';
    const scope:TicketScope = role==='employee' && (params.scope==='sent' || params.scope==='queue' || params.scope==='assigned') ? params.scope : 'all';
    const scoped = visible.filter(t=>scope==='all' || (scope==='sent' && t.creator_id===profile.id)
      || (scope==='assigned' && t.assignee_id===profile.id)
      || (scope==='queue' && t.status==='waiting' && t.department_id===profile.department_id && t.creator_id!==profile.id));
    const totals = {waiting:0,working:0,done:0};
    for (const entry of scoped) totals[entry.status]++;
    content=<TicketList profile={profile} departments={departments} tickets={scoped.filter(t=>status==='all'||t.status===status)} totals={totals} status={status} scope={scope} page={1}/>;
  }
  return <Shell profile={profile} department={profile.department_id ? departments[0].name : undefined} view={view} unread={role==='employee'?1:0}>
    <aside className="preview-bar">
      <strong>Xem trước local · Dữ liệu mẫu, chỉ xem</strong>
      <nav aria-label="Chọn vai trò xem trước">{Object.entries(roles).map(([key,label])=><a href={'/xem-thu/'+key} key={key} aria-current={key===role?'page':undefined}>{label}</a>)}</nav>
    </aside>
    {content}
  </Shell>;
}
