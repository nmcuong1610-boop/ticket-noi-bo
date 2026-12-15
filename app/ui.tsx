import Link from 'next/link';
import {Activity, ArrowUpRight, Bell, Check, ChevronLeft, ChevronRight, CircleCheck, ClipboardList, Clock3, Inbox, Layers3, LayoutGrid, ListChecks, LogOut, Plus, Settings2, Users} from 'lucide-react';
import {formatDate,priorities,roles,statuses,submissionTiming,type AccountBanEvent,type Department,type Event,type KpiRow,type Notice,type PendingReview,type Priority,type Profile,type Status,type Ticket,type TicketComment,type TicketReview,type TicketScope} from '../lib/model';
import {ActionForm,CommentForm,DepartmentField,RoleFields,SignIn} from './forms';
import {logout} from './actions';

export function Brand() {
  return <div className="brand"><span className="brand-icon"><Layers3 size={22}/></span><span>Điều phối<small>Không gian công việc</small></span></div>;
}
export function AuthScreen({setup=false,expired=false,disabled=false}:{setup?:boolean;expired?:boolean;disabled?:boolean}) {
  return <main className="login-layout">
    <aside className="login-panel"><Brand/><div><h2>Quản lý ticket nội bộ</h2><p>Tiếp nhận, xử lý và theo dõi kết quả công việc giữa các phòng ban.</p></div></aside>
    <section className="login-content"><div className="login-form">
      <div className="mobile-brand"><Brand/></div>
      <h1>{setup?'Kết nối Supabase':'Đăng nhập'}</h1>
      {setup ? <><p className="muted">Cấu hình dự án Supabase để bắt đầu sử dụng hệ thống ticket.</p><p className="feedback">Khai báo biến môi trường từ <code>.env.example</code> và áp dụng migration theo hướng dẫn trong <code>README.md</code>.</p></>
        : disabled ? <><p className="feedback error">Tài khoản chưa được cấp quyền hoặc đã bị cấm truy cập.</p><form action={logout}><button className="button primary">Đăng xuất</button></form></>
        : <><p className="muted">Sử dụng tài khoản công việc được quản trị viên cấp.</p><SignIn expired={expired}/></>}
    </div></section>
  </main>;
}
const names:Record<string,string> = {tickets:'Tổng quan',new:'Tạo ticket',detail:'Chi tiết ticket',accounts:'Tài khoản',departments:'Phòng ban',kpi:'Báo cáo KPI',notifications:'Thông báo'};
const ticketCode = (id:number) => '#TK-' + String(id).padStart(4,'0');
export function Shell({profile,department,view,unread,children}:{profile:Profile;department?:string;view:string;unread:number;children:React.ReactNode}) {
  const admin = profile.role==='admin';
  const canRequest = admin || profile.role==='employee';
  const links = [
    {view:'tickets',Icon:LayoutGrid},
    ...(admin || profile.role==='manager' ? [{view:'kpi',Icon:Activity}] : []),
    ...(canRequest ? [{view:'notifications',Icon:Bell}] : []),
    ...(admin ? [{view:'accounts',Icon:Users},{view:'departments',Icon:Settings2}] : []),
  ];
  const active = ['new','detail'].includes(view)?'tickets':view;
  return <div className="shell">
    <aside className="sidebar">
      <Link href="/" className="brand-link"><Brand/></Link>
      <nav aria-label="Điều hướng chính"><p className="nav-label">KHÔNG GIAN LÀM VIỆC</p>{links.map(({view:key,Icon})=>
        <Link key={key} href={'/?view='+key} className={active===key?'nav-link current':'nav-link'} aria-current={active===key?'page':undefined}>
          <Icon size={18}/><span>{names[key]}</span>{key==='notifications' && unread>0 && <span className="nav-count">{unread}</span>}
        </Link>)}</nav>
      <div className="sidebar-foot"><div className="avatar">{profile.name.trim().split(/\s+/).at(-1)?.slice(0,2).toUpperCase()}</div>
        <div className="profile-name"><strong>{profile.name}</strong><small>{roles[profile.role]}</small></div>
        <form action={logout}><button className="icon-button" title="Đăng xuất" aria-label="Đăng xuất"><LogOut size={17}/></button></form>
      </div>
    </aside>
    <div className="workspace">
      <header className="topbar"><span><Layers3 size={16}/> Công việc <ChevronRight size={14}/> <strong>{names[view]}</strong></span>
        {department && <span className="department-label">{department}</span>}
        {profile.employee_code && <span className="employee-code"><span className="sr-only">Mã nhân viên </span>{profile.employee_code}</span>}
        {canRequest && <Link className="icon-button bell" href="/?view=notifications" aria-label={unread?'Thông báo, '+unread+' chưa đọc':'Thông báo'}><Bell size={19}/>{unread>0 && <i/>}</Link>}
      </header>
      <main className="main-content">{children}</main>
    </div>
  </div>;
}
export function Heading({title,description,children}:{title:string;description?:string;children?:React.ReactNode}) {
  return <div className="page-heading"><div><h1>{title}</h1>{description && <p>{description}</p>}</div>{children}</div>;
}
export function Badge({status}:{status:Status}) {return <span className={'badge '+status}><i/>{statuses[status]}</span>}
function PriorityBadge({priority}:{priority:Priority}) {return <span className={'badge priority-'+priority}>{priorities[priority]}</span>}
function Empty({label}:{label:string}) {return <div className="empty"><Inbox size={25}/><p>{label}</p></div>}
function Back() {return <Link className="back" href="/?view=tickets"><ChevronLeft size={17}/> Danh sách ticket</Link>}
export function TicketList({profile,departments,tickets,totals,status,page,scope='all'}:{profile:Profile;departments:Department[];tickets:Ticket[];totals:Record<Status,number>;status:string;page:number;scope?:TicketScope}) {
  const count = totals.waiting+totals.working+totals.done;
  const found = status==='all'?count:totals[status as Status];
  const cards = [{label:'Tổng số ticket',value:count,Icon:ClipboardList,key:'all'}, {label:'Chờ nhận',value:totals.waiting,Icon:Inbox,key:'waiting'}, {label:'Đang xử lý',value:totals.working,Icon:Clock3,key:'working'}, {label:'Hoàn tất',value:totals.done,Icon:CircleCheck,key:'done'}];
  const employee = profile.role==='employee';
  const title = profile.role==='admin'?'Tất cả ticket':employee?'Ticket của tôi':'Ticket phòng ban';
  const subtitle = profile.role==='admin'?'Theo dõi và xử lý công việc của tất cả phòng ban.':employee?'Gửi yêu cầu và theo dõi công việc của phòng bạn.':'Theo dõi tiến độ xử lý công việc của phòng ban.';
  const scopes: {key:TicketScope;label:string}[] = [{key:'all',label:'Tất cả'}, {key:'sent',label:'Tôi đã gửi'}];
  if (profile.department_id) scopes.push({key:'queue',label:'Hàng chờ phòng tôi'},{key:'assigned',label:'Tôi xử lý'});
  const listLink = (nextScope:TicketScope,nextStatus:string,nextPage=1) => '/?'+new URLSearchParams({
    view:'tickets',scope:nextScope,status:nextStatus,page:String(nextPage),
  });
  return <>
    <Heading title={title} description={subtitle}>{(employee || profile.role==='admin') && <Link className="button primary" href="/?view=new"><Plus size={18}/> Tạo ticket</Link>}</Heading>
    {employee && <>
      {!profile.department_id && <p className="feedback ticket-scope">Liên hệ quản trị viên để được gán phòng ban và nhận ticket.</p>}
      <nav className="card tabs ticket-scope" aria-label="Phạm vi ticket">{scopes.map(({key,label})=><Link key={key}
        href={listLink(key,'all')} className={scope===key?'selected':''} aria-current={scope===key?'page':undefined}>{label}</Link>)}</nav>
    </>}
    <div className="metrics">{cards.map(({label,value,Icon,key})=><Link key={key} href={listLink(scope,key)} className={'metric '+key}>
      <span className="metric-icon"><Icon size={19}/></span><small>{label}</small><strong>{value}</strong>
    </Link>)}</div>
    <section className="card">
      <div className="card-head"><h2>Danh sách ticket</h2><span className="muted">{found} ticket</span></div>
      <nav className="tabs" aria-label="Lọc trạng thái">{cards.map(({key,label})=><Link aria-current={status===key?'page':undefined} className={status===key?'selected':''} key={key} href={listLink(scope,key)}>{key==='all'?'Tất cả':label}</Link>)}</nav>
      {tickets.length===0 ? <Empty label="Chưa có ticket ở trạng thái này."/> : <div className="table-scroll"><table>
        <thead><tr><th>Ticket</th><th>Phòng ban</th><th>Trạng thái</th><th>Ưu tiên</th><th>Hạn xử lý</th><th><span className="sr-only">Mở chi tiết</span></th></tr></thead>
        <tbody>{tickets.map(t=><tr key={t.id}>
          <td><Link className="ticket-title" href={'/?ticket='+t.id}><small>{ticketCode(t.id)}</small>{t.title}</Link></td>
          <td>{departments.find(d=>d.id===t.department_id)?.name ?? '—'}</td>
          <td><Badge status={t.status}/></td><td><PriorityBadge priority={t.priority}/></td><td className="nowrap">{formatDate(t.due_at)}</td>
          <td><Link className="icon-button" href={'/?ticket='+t.id} aria-label={'Mở '+ticketCode(t.id)}><ArrowUpRight size={17}/></Link></td>
        </tr>)}</tbody>
      </table></div>}
      {found>20 && <div className="pagination">
        {page>1 && <Link className="button secondary" href={listLink(scope,status,page-1)}>Trang trước</Link>}
        <small>Trang {page} / {Math.ceil(found/20)}</small>
        {page<Math.ceil(found/20) && <Link className="button secondary" href={listLink(scope,status,page+1)}>Trang sau</Link>}
      </div>}
    </section>
  </>;
}
export function NewTicket({departments}:{departments:Department[]}) {
  return <><Back/><Heading title="Tạo ticket" description="Gửi yêu cầu đến phòng ban phụ trách."/>
    <section className="card padded form-width">{departments.length===0 ? <Empty label="Chưa có phòng ban tiếp nhận. Hãy liên hệ quản trị viên."/> :
      <ActionForm operation="create" label="Gửi ticket">
        <label>Tiêu đề<input name="title" maxLength={160} required placeholder="Tóm tắt công việc cần xử lý"/></label>
        <div className="form-grid"><DepartmentField departments={departments}/><label>Hạn xử lý (giờ Việt Nam)<input type="datetime-local" name="due" required/></label></div>
        <label>Mức ưu tiên<select name="priority" defaultValue="medium" required>
          {Object.entries(priorities).map(([value,label])=><option key={value} value={value}>{label}</option>)}
        </select></label>
        <label>Mô tả công việc<textarea name="description" rows={5} maxLength={10000} required placeholder="Nêu yêu cầu và kết quả mong muốn"/></label>
      </ActionForm>}</section>
  </>;
}
export function Detail({ticket,department,events,profile,comments=[],review}:{ticket:Ticket|null;department?:string;events:Event[];profile:Profile;comments?:TicketComment[];review?:TicketReview|null}) {
  if (!ticket) return <><Back/><Heading title="Không tìm thấy ticket" description="Ticket này không còn trong danh sách bạn có thể truy cập."/></>;
  const admin = profile.role==='admin';
  const canClaim = admin || (profile.role==='employee' && ticket.department_id===profile.department_id && ticket.creator_id!==profile.id);
  const canComplete = admin || (profile.role==='employee' && ticket.assignee_id===profile.id);
  return <><Back/><Heading title={ticket.title} description={ticketCode(ticket.id)}><Badge status={ticket.status}/></Heading>
    <div className="detail-grid">
      <section className="card padded detail"><h2>Yêu cầu công việc</h2>
        <div className="detail-meta">
          <div><small>Phòng xử lý</small><strong>{department}</strong></div>
          <div><small>Mức ưu tiên</small><PriorityBadge priority={ticket.priority}/></div>
          <div><small>{review?.locked_due_at?'Hạn đã khóa':'Hạn xử lý'}</small><strong>{formatDate(review?.locked_due_at ?? ticket.due_at)}</strong></div>
          {review?.submitted_at && <div><small>Giờ nộp kết quả</small><strong>{formatDate(review.submitted_at)}</strong></div>}
          {review?.submitted_at && <div><small>Tiến độ nộp</small><strong>{submissionTiming(review.late_minutes,review.locked_due_at)}</strong></div>}
          {review?.submitted_at && <div><small>Duyệt kết quả</small><strong>{review.approved_at?'Đã duyệt · '+formatDate(review.approved_at):review.rejected_at?'Đã từ chối · '+formatDate(review.rejected_at):'Chờ duyệt'}</strong></div>}
        </div>
        {review?.rejection_reason && <div className="feedback error review-reason">
          <strong>Lý do từ chối</strong><p className="prewrap">{review.rejection_reason}</p>
        </div>}
        <p className="prewrap">{ticket.description}</p>
        {ticket.result && <div className="result"><h2><CircleCheck size={19}/> Kết quả xử lý</h2><p className="prewrap">{ticket.result}</p></div>}
        {canClaim && ticket.status==='waiting' && <ActionForm operation="claim" id={ticket.id} label="Nhận ticket"/>}
        {canComplete && ticket.status==='working' && <ActionForm operation="complete" id={ticket.id} label="Hoàn tất ticket">
          <label>Kết quả xử lý<textarea name="result" rows={5} required maxLength={10000} placeholder="Ghi nội dung đã xử lý và kết quả bàn giao"/></label>
        </ActionForm>}
      </section>
      <aside className="card padded"><h2>Lịch sử xử lý</h2><ol className="timeline">{events.map(e=><li key={e.id}><span><Check size={13}/></span><div><strong>{e.status==='waiting'?'Đã gửi ticket':e.status==='working'?'Đã nhận ticket':'Đã hoàn tất'}</strong><small>{formatDate(e.created_at)}</small></div></li>)}</ol></aside>
    </div>
    <section className="card padded discussion" aria-labelledby="discussion-title">
      <h2 id="discussion-title">Trao đổi</h2>
      {comments.length===0 ? <p className="muted">Chưa có trao đổi trong ticket này.</p> :
        <ol className="comment-list">{comments.map(comment=><li key={comment.id} className="comment">
          <header><strong>{comment.author_name}</strong><time dateTime={comment.created_at}>{formatDate(comment.created_at)}</time></header>
          {comment.body && <p className="prewrap">{comment.body}</p>}
          {comment.image_path && <a className="comment-image" href={'/ticket-image/'+comment.id} target="_blank" rel="noreferrer">
            <img src={'/ticket-image/'+comment.id} alt={'Ảnh đính kèm của '+comment.author_name} loading="lazy"/>
          </a>}
        </li>)}</ol>}
      <CommentForm ticket={ticket.id}/>
    </section>
  </>;
}
export function Notifications({items}:{items:Notice[]}) {
  return <><Heading title="Thông báo" description="Kết quả xử lý các yêu cầu bạn đã gửi."/><section className="card">
    {items.length===0?<Empty label="Bạn chưa có thông báo."/>:items.map(n=><div className="activity-row" key={n.id}>
      <span className="metric-icon"><CircleCheck size={20}/></span><div className="activity-body"><Link href={'/?ticket='+n.ticket_id}>{ticketCode(n.ticket_id)} đã hoàn tất</Link><small>{formatDate(n.created_at)}{!n.read_at?' · Chưa đọc':''}</small></div>
      {!n.read_at&&<ActionForm operation="read" id={n.id} label="Đánh dấu đã đọc" variant="secondary" inline/>}
    </div>)}
  </section></>;
}
export function Departments({items}:{items:Department[]}) {
  return <><Heading title="Phòng ban" description="Quản lý các phòng ban tiếp nhận ticket."/><div className="detail-grid">
    <section className="card"><div className="card-head"><h2>Danh sách phòng ban</h2></div>{items.length===0?<Empty label="Chưa có phòng ban."/>:items.map(d=><div className="activity-row" key={d.id}><span className="metric-icon"><Layers3 size={18}/></span><strong>{d.name}</strong></div>)}</section>
    <section className="card padded"><h2>Tạo phòng ban</h2><ActionForm operation="department" label="Tạo phòng ban"><label>Tên phòng ban<input name="name" required maxLength={100}/></label></ActionForm></section>
  </div></>;
}
export function Accounts({items,departments,profile,banEvents=[]}:{items:Profile[];departments:Department[];profile:Profile;banEvents?:AccountBanEvent[]}) {
  const names = new Map(items.map(item=>[item.id,item.name]));
  const history = new Map<string,AccountBanEvent[]>();
  for (const event of banEvents) {
    const events = history.get(event.account_id) ?? [];
    events.push(event);
    history.set(event.account_id,events);
  }
  return <><Heading title="Tài khoản" description="Mời nhân viên và cấu hình quyền sử dụng hệ thống."/><div className="detail-grid">
    <section className="card"><div className="card-head"><h2>Danh sách tài khoản</h2></div>{items.map(p=><details className="account" key={p.id}>
      <summary><span><strong>{p.name}</strong><small>{p.email}</small>
        {p.employee_code && <small>Mã nhân viên {p.employee_code}</small>}
      </span><span className={'badge '+(p.active?'done':'banned')}>{p.active?'Hoạt động':'Đã cấm'}</span></summary>
      <p className="muted">{roles[p.role]}{p.department_id?' · '+(departments.find(d=>d.id===p.department_id)?.name ?? ''):''}</p>
      {p.role==='employee' && !p.department_id && <p className="muted">Chưa được gán phòng ban</p>}
      {p.id!==profile.id && <>
        <ActionForm operation="account" id={p.id} label="Lưu cấu hình">
          <RoleFields key={p.role+':'+p.department_id} departments={departments} role={p.role} department={p.department_id}/>
        </ActionForm>
        <div className="account-access">
          {p.active ? <ActionForm key="ban" operation="ban" id={p.id} label="Cấm tài khoản" variant="danger">
            <label>Lý do cấm<textarea name="reason" rows={2} maxLength={500} required/></label>
          </ActionForm> : <ActionForm key="unban" operation="unban" id={p.id} label="Gỡ cấm" variant="secondary"/>}
        </div>
      </>}
      {history.has(p.id) && <details className="account-history"><summary>Lịch sử cấm tài khoản</summary>
        <ol className="timeline">{history.get(p.id)?.map(event=><li key={event.id}><div>
          <strong>{event.banned?'Đã cấm':'Đã gỡ cấm'}</strong>
          <small>{formatDate(event.created_at)} · {names.get(event.actor_id) ?? 'Quản trị viên'}</small>
          {event.reason && <small className="prewrap">{event.reason}</small>}
        </div></li>)}</ol>
      </details>}
    </details>)}</section>
    <section className="card padded"><h2>Mời tài khoản</h2><ActionForm operation="invite" label="Gửi lời mời">
      <label>Họ và tên<input name="name" required maxLength={100}/></label><label>Email công việc<input name="email" type="email" required maxLength={254}/></label>
      <RoleFields departments={departments}/>
    </ActionForm></section>
  </div></>;
}
export function Kpi({rows,pending,month,currentMonth}:{rows:KpiRow[];pending:PendingReview[];month:string;currentMonth:string}) {
  const format = new Intl.NumberFormat('vi-VN',{maximumFractionDigits:1});
  const rate = (numerator:number,denominator:number) => denominator ? format.format(numerator/denominator*100)+'%' : 'N/A';
  return <><Heading title="Báo cáo KPI" description="Tính theo tháng của hạn đã khóa, theo giờ Việt Nam."/>
    <section className="card report"><div className="card-head"><div className="report-title"><h2>Kết quả theo kỳ</h2>
      <span className={'badge '+(month===currentMonth?'waiting':'done')}>{month===currentMonth?'Tạm tính':'Đã chốt'}</span></div>
      <form className="month-form" action="/"><input name="view" value="kpi" type="hidden"/><label className="sr-only" htmlFor="report-month">Tháng báo cáo</label>
        <input id="report-month" type="month" name="month" defaultValue={month} key={month} max={currentMonth} required/><button className="button secondary">Xem báo cáo</button></form></div>
      <div className="table-scroll"><table><thead><tr>
        <th>Nhân viên</th><th>Đến hạn có căn cứ (D)</th><th>Đã duyệt tại mốc chốt (A)</th><th>Đúng hạn đã duyệt (O)</th>
        <th>Tỷ lệ hoàn thành</th><th>Tỷ lệ đúng hạn trong số đã duyệt</th>
      </tr></thead><tbody>{rows.length ? rows.map(row=><tr key={row.handler_id}>
        <td>{row.handler_name}</td><td>{row.due_count}</td><td>{row.approved_count}</td><td>{row.on_time_count}</td>
        <td>{rate(row.approved_count,row.due_count)}</td><td>{rate(row.on_time_count,row.approved_count)}</td>
      </tr>) : <tr><td>Chưa có căn cứ trong kỳ</td><td>0</td><td>0</td><td>0</td><td>N/A</td><td>N/A</td></tr>}</tbody></table></div>
    </section>
    <section className="card"><div className="card-head"><h2>Chờ duyệt kết quả</h2><span className="muted">{pending.length} ticket</span></div>
      {pending.length===0?<Empty label="Không có kết quả chờ duyệt."/>:pending.map(s=><div className="activity-row" key={s.ticket_id}>
        <span className="metric-icon"><ListChecks size={19}/></span><div className="activity-body"><Link href={'/?ticket='+s.ticket_id}>{ticketCode(s.ticket_id)} · {s.handler_name}</Link>
          <small>Giờ nộp {formatDate(s.submitted_at)}{s.locked_due_at?' · Hạn đã khóa '+formatDate(s.locked_due_at):''}</small></div>
        <span className={'badge '+(s.late_minutes!==null?'waiting':s.locked_due_at?'done':'working')}>{submissionTiming(s.late_minutes,s.locked_due_at)}</span>
        <div className="kpi-review-actions">
          <ActionForm operation="approve" id={s.ticket_id} label="Duyệt" variant="secondary" inline/>
          <div className="kpi-rejection">
            <ActionForm operation="reject" id={s.ticket_id} label="Từ chối" variant="danger">
              <label>Lý do từ chối<input name="reason" maxLength={500} required/></label>
            </ActionForm>
          </div>
        </div>
      </div>)}
    </section>
  </>;
}
