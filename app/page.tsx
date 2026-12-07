import {supabase} from '../lib/supabase';
import {monthOf,roles,type AccountBanEvent,type Department,type Event,type KpiRow,type Notice,type PendingReview,type Profile,type Role,type Status,type Ticket,type TicketComment,type TicketReview,type TicketScope} from '../lib/model';
import {cookies} from 'next/headers';
import {LocalPreview} from './local-preview';
import {Accounts,AuthScreen,Departments,Detail,Heading,Kpi,NewTicket,Notifications,Shell,TicketList} from './ui';
import {LiveUpdates} from './realtime';

type Search = Record<string,string|string[]|undefined>;
type QueryResult<T> = {data:T|null;error:{message:string}|null};
function unwrap<T>({data,error}:QueryResult<T>) {
  if (error) throw new Error(error.message);
  return data;
}
async function readAll<T>(query:(start:number,end:number)=>PromiseLike<QueryResult<unknown>>) {
  const items:T[] = [];
  for (let offset=0;;offset+=500) {
    const batch = unwrap(await query(offset,offset+499)) ?? [];
    if (!Array.isArray(batch)) throw new Error('Expected a list of dashboard records.');
    items.push(...batch as T[]);
    if (batch.length<500) return items;
  }
}
export default async function Page({searchParams}:{searchParams:Promise<Search>}) {
  const params = await searchParams;
  if (process.env.NODE_ENV==='development' && process.env.LOCAL_UI_PREVIEW==='1') {
    const role = (await cookies()).get('ticket-preview-role')?.value;
    return <LocalPreview params={params} role={role && Object.hasOwn(roles,role) ? role as Role : 'employee'}/>;
  }
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) return <AuthScreen setup/>;
  const db = await supabase();
  const {data:{user}} = await db.auth.getUser();
  if (!user) return <AuthScreen expired={params.auth==='expired'}/>;
  const profileResult = await db.from('profiles').select('*').eq('id',user.id).maybeSingle<Profile>();
  if (profileResult.error) {
    console.error('Read profile:',profileResult.error.message);
    return <main className="auth-screen"><section className="auth-card"><Heading title="Không tải được tài khoản" description="Kiểm tra kết nối và thử tải lại trang."/></section></main>;
  }
  const profile = profileResult.data;
  if (!profile?.active) return <AuthScreen disabled/>;

  const admin = profile.role==='admin';
  const canRequest = admin || profile.role==='employee';
  const canReviewKpi = admin || profile.role==='manager';
  let view = admin && params.view!=='tickets' && typeof params.status!=='string' ? 'accounts' : 'tickets';
  const ticketId = typeof params.ticket==='string' ? Number(params.ticket) : NaN;
  if (Number.isSafeInteger(ticketId) && ticketId>0) view='detail';
  else if (canRequest && (params.view==='new' || params.view==='notifications')) view=params.view;
  else if (canReviewKpi && params.view==='kpi') view='kpi';
  else if (admin && (params.view==='accounts' || params.view==='departments')) view=params.view;

  let content:React.ReactNode;
  let deptName:string|undefined;
  let unread = 0;
  try {
    const [departments,unreadResult] = await Promise.all([
      readAll<Department>((a,b)=>db.from('departments').select('*').order('name').order('id').range(a,b).returns<Department[]>()),
      canRequest ? db.from('notifications').select('id',{count:'exact',head:true}).is('read_at',null) : null,
    ]);
    if (unreadResult?.error) throw new Error(unreadResult.error.message);
    unread = unreadResult?.count ?? 0;
    deptName = departments.find(d=>d.id===profile.department_id)?.name;

    if (view==='departments') content=<Departments items={departments}/>;
    else if (view==='accounts') {
      const [items,banEvents] = await Promise.all([
        readAll<Profile>((a,b)=>db.from('profiles').select('*').order('name').order('id').range(a,b).returns<Profile[]>()),
        readAll<AccountBanEvent>((a,b)=>db.from('account_ban_events').select('*').order('id',{ascending:false}).range(a,b).returns<AccountBanEvent[]>()),
      ]);
      content=<Accounts items={items} departments={departments} profile={profile} banEvents={banEvents}/>;
    } else if (view==='notifications') {
      const items = await readAll<Notice>((a,b)=>db.from('notifications').select('*').order('id',{ascending:false}).range(a,b).returns<Notice[]>());
      content=<Notifications items={items}/>;
    } else if (view==='new') content=<NewTicket departments={departments}/>;
    else if (view==='detail') {
      const [ticket, events, comments, review] = await Promise.all([
        db.from('tickets').select('*').eq('id',ticketId).maybeSingle<Ticket>().then(unwrap),
        db.from('ticket_events').select('id,status,created_at').eq('ticket_id',ticketId).order('id').returns<Event[]>().then(unwrap),
        readAll<TicketComment>((a,b)=>db.from('ticket_comments').select('id,author_name,body,image_path,created_at').eq('ticket_id',ticketId)
          .order('created_at').order('id').range(a,b).returns<TicketComment[]>()),
        db.rpc('ticket_review_status',{p_ticket:ticketId}).maybeSingle<TicketReview>().then(unwrap),
      ]);
      content=<Detail key={ticketId} ticket={ticket} events={events ?? []} comments={comments} review={review} department={departments.find(d=>d.id===ticket?.department_id)?.name} profile={profile}/>;
    } else if (view==='kpi') {
      const current = monthOf(new Date().toISOString());
      const month = typeof params.month==='string' && /^[2-9]\d{3}-(0[1-9]|1[0-2])$/.test(params.month) && params.month<=current ? params.month : current;
      const [rows,pending] = await Promise.all([
        readAll<KpiRow>((a,b)=>db.rpc('ticket_kpi_report',{p_month:month+'-01'})
          .order('handler_name').order('handler_id').range(a,b)),
        readAll<PendingReview>((a,b)=>db.rpc('pending_ticket_reviews')
          .order('ticket_id',{ascending:false}).range(a,b)),
      ]);
      content=<Kpi rows={rows} pending={pending} month={month} currentMonth={current}/>;
    } else {
      const states:Status[]=['waiting','working','done'];
      const status = states.find(s=>s===params.status) ?? 'all';
      let scope:TicketScope = 'all';
      if (profile.role==='employee') {
        if (params.scope==='sent') scope='sent';
        else if (profile.department_id && (params.scope==='queue' || params.scope==='assigned')) scope=params.scope;
      }
      const list = (head=false) => {
        const query = db.from('tickets').select('*',head?{count:'exact',head:true}:undefined);
        if (scope==='sent') query.eq('creator_id',profile.id);
        if (scope==='assigned') query.eq('assignee_id',profile.id);
        if (scope==='queue') query.eq('department_id',profile.department_id).eq('status','waiting').neq('creator_id',profile.id);
        return query;
      };
      const counts = await Promise.all(states.map(s=>list(true).eq('status',s)));
      const totals:Record<Status,number> = {waiting:0,working:0,done:0};
      counts.forEach((r,i)=>{if(r.error) throw new Error(r.error.message);totals[states[i]]=r.count ?? 0;});
      const total = status==='all'?totals.waiting+totals.working+totals.done:totals[status];
      const requested = Number(params.page);
      const page = Number.isSafeInteger(requested) ? Math.max(1,Math.min(requested,Math.ceil(total/20))) : 1;
      const query = list().order('id',{ascending:false}).range((page-1)*20,page*20-1);
      if (status!=='all') query.eq('status',status);
      const tickets = unwrap(await query.returns<Ticket[]>()) ?? [];
      content=<TicketList profile={profile} departments={departments} tickets={tickets} totals={totals} status={status} page={page} scope={scope}/>;
    }
  } catch (error) {
    console.error('Dashboard:',error instanceof Error?error.message:error);
    content=<Heading title="Không tải được dữ liệu" description="Kiểm tra kết nối và thử tải lại trang."/>;
  }
  return <Shell profile={profile} department={deptName} view={view} unread={unread}><LiveUpdates profile={profile} ticketId={view==='detail'?ticketId:undefined}/>{content}</Shell>;
}
