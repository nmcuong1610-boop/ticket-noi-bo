import {Accounts,Departments,Detail,Kpi,NewTicket,Notifications,Shell,TicketList} from './ui';
import {monthOf,roles,type Department,type Profile,type Role,type Ticket} from '../lib/model';

type Search = Record<string,string|string[]|undefined>;
const departments:Department[] = [{id:'it',name:'Công nghệ thông tin'},{id:'ops',name:'Hành chính'}];
const people:Record<Role,Profile> = {
  admin:{id:'admin',name:'Nguyễn Minh An',email:'an@example.test',role:'admin',department_id:null,active:true},
  requester:{id:'requester',name:'Phạm Thu Linh',email:'linh@example.test',role:'requester',department_id:null,active:true},
  handler:{id:'handler',name:'Trần Hoàng Nam',email:'nam@example.test',role:'handler',department_id:'it',active:true},
  manager:{id:'manager',name:'Lê Khánh Vy',email:'vy@example.test',role:'manager',department_id:'it',active:true},
};

export function LocalPreview({params,role}:{params:Search;role:Role}) {
  const now = new Date().toISOString();
  const due = new Date(Date.now()+86400000).toISOString();
  const lateDue = new Date(Date.parse(now)-95*60000).toISOString();
  const profile = people[role];
  const common = {department_id:'it',creator_id:'requester',due_at:due,created_at:now,description:'Kiểm tra yêu cầu, xử lý và cập nhật kết quả cho người gửi.'};
  const tickets:Ticket[] = [
    {...common,id:25,title:'Cấp quyền truy cập thư mục dự án',status:'waiting',assignee_id:null,completed_at:null,result:null},
    {...common,id:24,title:'Kiểm tra lỗi đăng nhập máy chấm công',status:'working',assignee_id:'handler',completed_at:null,result:null},
    {...common,id:23,due_at:lateDue,title:'Thiết lập máy tính cho nhân viên mới',status:'done',assignee_id:'handler',completed_at:now,result:'Đã cài đặt phần mềm và bàn giao máy tính cho nhân viên.'},
    {...common,id:22,title:'Khôi phục quyền truy cập máy in',status:'done',assignee_id:'handler',completed_at:now,result:'Đã kiểm tra kết nối và in thử thành công.'},
  ];
  let view = 'tickets';
  let content:React.ReactNode;
  const admin = role==='admin';
  const canRequest = admin || role==='requester';
  const ticket = tickets.find(t=>String(t.id)===params.ticket);
  const notices = [{id:1,ticket_id:23,read_at:null,created_at:now}];
  const pending = {ticket_id:23,handler_name:people.handler.name,submitted_at:now,locked_due_at:lateDue,late_minutes:95};

  if (ticket) {
    view = 'detail';
    const trail = (['waiting','working','done'] as const).slice(0,['waiting','working','done'].indexOf(ticket.status)+1);
    const review = ticket.assignee_id ? {locked_due_at:ticket.due_at,submitted_at:ticket.completed_at,approved_at:ticket.id===22?now:null,late_minutes:ticket.id===23?95:null} : null;
    content = <Detail key={ticket.id} ticket={ticket} department={departments[0].name} events={trail.map((status,id)=>({id,status,created_at:now}))} profile={profile} review={review}/>;
  } else if (canRequest && params.view==='new') {
    view='new';
    content=<NewTicket departments={departments}/>;
  } else if (canRequest && params.view==='notifications') {
    view='notifications';
    content=<Notifications items={notices}/>;
  } else if ((admin || role==='manager') && params.view==='kpi') {
    view='kpi';
    content=<Kpi rows={[{handler_id:people.handler.id,handler_name:people.handler.name,due_count:3,approved_count:1,on_time_count:1}]}
      pending={[pending]} month={monthOf(now)} currentMonth={monthOf(now)}/>;
  } else if (admin && params.view!=='tickets' && typeof params.status!=='string') {
    view = params.view==='departments'?'departments':'accounts';
    content = view==='departments' ? <Departments items={departments}/> : <Accounts items={Object.values(people)} departments={departments} profile={profile}/>;
  } else {
    const status = ['waiting','working','done'].find(s=>s===params.status) ?? 'all';
    content=<TicketList profile={profile} departments={departments} tickets={tickets.filter(t=>status==='all'||t.status===status)} totals={{waiting:1,working:1,done:2}} status={status} page={1}/>;
  }
  return <Shell profile={profile} department={profile.department_id ? departments[0].name : undefined} view={view} unread={role==='requester'?1:0}>
    <aside className="preview-bar">
      <strong>Xem trước local · Dữ liệu mẫu, chỉ xem</strong>
      <nav aria-label="Chọn vai trò xem trước">{Object.entries(roles).map(([key,label])=><a href={'/xem-thu/'+key} key={key} aria-current={key===role?'page':undefined}>{label}</a>)}</nav>
    </aside>
    {content}
  </Shell>;
}
