'use server';

import {revalidatePath} from 'next/cache';
import {redirect} from 'next/navigation';
import {createClient} from '@supabase/supabase-js';
import {supabase} from '../lib/supabase';
import {priorities,roles,type Profile,type Role} from '../lib/model';

export type ActionResult = {error?:string; success?:string};
const field = (form:FormData,key:string) => String(form.get(key) ?? '').trim();
const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const errorText = (error:{code?:string; message:string}) => {
  if (error.code === 'P0001') return error.message;
  if (error.code === '23505') return 'Thông tin này đã tồn tại.';
  if (['23502','23503','23514','22P02'].includes(error.code ?? '')) return 'Dữ liệu không hợp lệ. Vui lòng kiểm tra lại biểu mẫu.';
  console.error('Ticket action:',error.code,error.message);
  return 'Không thể lưu thay đổi. Vui lòng thử lại.';
};

export async function login(_:ActionResult, form:FormData):Promise<ActionResult> {
  const client = await supabase();
  const {data,error} = await client.auth.signInWithPassword({email:field(form,'email'),password:String(form.get('password') ?? '')});
  if (error || !data.user) return {error:'Email hoặc mật khẩu không đúng.'};
  const {data:profile} = await client.from('profiles').select('active').eq('id',data.user.id).maybeSingle();
  if (!profile?.active) {
    await client.auth.signOut({scope:'local'});
    return {error:'Tài khoản chưa được cấp quyền hoặc đã bị cấm truy cập.'};
  }
  redirect('/');
}

export async function logout() {
  if (process.env.NODE_ENV==='development' && process.env.LOCAL_UI_PREVIEW==='1') redirect('/');
  const client = await supabase();
  await client.auth.signOut({scope:'local'});
  redirect('/');
}

export async function requestPasswordReset(_:ActionResult,form:FormData):Promise<ActionResult> {
  const email = field(form,'email').toLowerCase();
  if (email.length>254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return {error:'Hãy nhập email hợp lệ.'};
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) {
    return {error:'Chưa thể gửi liên kết. Vui lòng thử lại sau.'};
  }
  const client = await supabase();
  const {error} = await client.auth.resetPasswordForEmail(email);
  if (error) console.error('Password reset request:',error.code ?? error.status);
  return {success:'Nếu email thuộc tài khoản của bạn, hệ thống sẽ gửi liên kết đặt lại mật khẩu. Hãy kiểm tra hộp thư và mục Spam.'};
}

export async function confirmPasswordReset(_:ActionResult,form:FormData):Promise<ActionResult> {
  const token_hash = field(form,'token_hash');
  const expired = {error:'Liên kết không hợp lệ hoặc đã hết hạn. Hãy yêu cầu liên kết mới.'};
  if (!/^[a-zA-Z0-9_-]{16,160}$/.test(token_hash) || !process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) return expired;
  const client = await supabase();
  const {data,error} = await client.auth.verifyOtp({token_hash,type:'recovery'});
  if (error || !data.user) return expired;
  const {data:profile} = await client.from('profiles').select('active').eq('id',data.user.id).maybeSingle();
  if (!profile?.active) {
    await client.auth.signOut({scope:'local'});
    return {error:'Tài khoản chưa được cấp quyền hoặc đã bị cấm truy cập.'};
  }
  redirect('/thiet-lap-mat-khau');
}

export async function setPassword(_:ActionResult,form:FormData):Promise<ActionResult> {
  const password = String(form.get('password') ?? '');
  if (password.length < 10 || password !== form.get('confirm')) return {error:'Mật khẩu cần ít nhất 10 ký tự và hai lần nhập phải trùng nhau.'};
  const client = await supabase();
  const {data:{user}} = await client.auth.getUser();
  if (!user) return {error:'Phiên thiết lập đã hết hạn. Vui lòng mở lại liên kết hợp lệ.'};
  const {data:profile} = await client.from('profiles').select('active').eq('id',user.id).maybeSingle();
  if (!profile?.active) return {error:'Tài khoản chưa được cấp quyền hoặc đã bị cấm truy cập.'};
  const {error} = await client.auth.updateUser({password});
  if (error) return {error:'Không thể lưu mật khẩu. Hãy dùng mật khẩu mạnh hơn hoặc thử lại.'};
  redirect('/');
}

export async function mutate(_:ActionResult,form:FormData):Promise<ActionResult> {
  if (process.env.NODE_ENV==='development' && process.env.LOCAL_UI_PREVIEW==='1') return {error:'Bản xem trước sử dụng dữ liệu mẫu. Thao tác này cần kết nối Supabase.'};
  const client = await supabase();
  const {data:{user}} = await client.auth.getUser();
  if (!user) return {error:'Phiên đăng nhập đã hết hạn.'};
  const operation = field(form,'operation');
  const rawId = field(form,'id');
  const id = Number(rawId);
  if (['claim','complete','approve','reject','read'].includes(operation) && (!Number.isSafeInteger(id) || id <= 0)) return {error:'Mã ticket hoặc thông báo không hợp lệ.'};

  let response;
  switch (operation) {
    case 'create': {
      const due = field(form,'due');
      if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(due) || !Number.isFinite(Date.parse(due + ':00+07:00'))) return {error:'Hạn xử lý không hợp lệ.'};
      const priority = field(form,'priority') || 'medium';
      if (!Object.hasOwn(priorities,priority)) return {error:'Mức ưu tiên không hợp lệ.'};
      response = await client.rpc('create_ticket',{p_title:field(form,'title'),p_description:field(form,'description'),p_department:field(form,'department'),p_due_at:due + ':00+07:00',p_priority:priority});
      if (!response.error) redirect('/?ticket=' + response.data);
      break;
    }
    case 'claim': response = await client.rpc('claim_ticket',{p_id:id}); break;
    case 'complete': response = await client.rpc('complete_ticket',{p_id:id,p_result:field(form,'result')}); break;
    case 'approve': response = await client.rpc('approve_score',{p_id:id}); break;
    case 'reject': {
      const reason = field(form,'reason');
      if (!reason || reason.length>500) return {error:'Nhập lý do từ chối từ 1 đến 500 ký tự.'};
      response = await client.rpc('reject_score',{p_id:id,p_reason:reason});
      break;
    }
    case 'read': response = await client.rpc('read_notification',{p_id:id}); break;
    case 'department': response = await client.rpc('create_department',{p_name:field(form,'name')}); break;
    case 'ban':
    case 'unban': {
      if (!uuid.test(rawId)) return {error:'Tài khoản không hợp lệ.'};
      response = await client.rpc('set_account_banned',{
        p_id:rawId,p_banned:operation==='ban',p_reason:operation==='ban' ? field(form,'reason') : null,
      });
      if (response.error) return {error:errorText(response.error)};
      revalidatePath('/');
      return {success:operation==='ban' ? 'Đã cấm tài khoản.' : 'Đã gỡ cấm tài khoản.'};
    }
    case 'account':
    case 'invite': {
      const role = field(form,'role') as Role;
      if (!Object.hasOwn(roles,role)) return {error:'Vai trò không hợp lệ.'};
      const department = role === 'manager' || role === 'employee' ? field(form,'department') : null;
      if (department !== null && !uuid.test(department)) return {error:'Hãy chọn phòng ban.'};
      if (operation === 'account') {
        if (!uuid.test(rawId)) return {error:'Tài khoản không hợp lệ.'};
        response = await client.rpc('configure_account',{p_id:rawId,p_role:role,p_department:department});
        break;
      }
      const {data} = await client.from('profiles').select('role,active').eq('id',user.id).maybeSingle<Pick<Profile,'role'|'active'>>();
      if (!data?.active || data.role !== 'admin') return {error:'Bạn không có quyền mời tài khoản.'};
      const name = field(form,'name');
      const email = field(form,'email').toLowerCase();
      if (!name || name.length > 100 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return {error:'Hãy nhập họ tên và email hợp lệ.'};
      const secret = process.env.SUPABASE_SECRET_KEY;
      if (!secret) return {error:'Máy chủ chưa được cấu hình để gửi lời mời.'};
      const reservation = await client.rpc('prepare_account_invite',{p_email:email,p_name:name,p_role:role,p_department:department});
      if (reservation.error) return {error:errorText(reservation.error)};
      const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,secret,{auth:{persistSession:false,autoRefreshToken:false}});
      const {error} = await admin.auth.admin.inviteUserByEmail(email,{data:{ticket_invite:reservation.data}});
      if (error) {
        await client.rpc('cancel_account_invite',{p_email:email,p_token:reservation.data});
        if (['email_exists','user_already_exists'].includes(error.code ?? '')) return {error:'Email này đã có tài khoản.'};
        console.error('Invite:',error.code,error.status);
        return {error:'Không thể gửi lời mời. Kiểm tra cấu hình email Supabase và thử lại.'};
      }
      revalidatePath('/');
      return {success:'Đã gửi lời mời qua email.'};
    }
    default: return {error:'Thao tác không hợp lệ.'};
  }
  if (response.error) return {error:errorText(response.error)};
  revalidatePath('/');
  return {success:'Đã lưu thay đổi.'};
}
