'use server';

import {revalidatePath} from 'next/cache';
import {supabase} from '../lib/supabase';
import {TICKET_IMAGE_BUCKET,TICKET_IMAGE_BYTES,TICKET_IMAGE_TYPES,type TicketImageExtension} from '../lib/ticket-images';
import type {ActionResult} from './actions';

function detectImage(header:Buffer):TicketImageExtension|null {
  if (header.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) return 'png';
  if (header.subarray(0,3).equals(Buffer.from([255,216,255]))) return 'jpg';
  if (header.toString('ascii',0,4)==='RIFF' && header.toString('ascii',8,12)==='WEBP') return 'webp';
  return null;
}

export async function postComment(_:ActionResult,form:FormData):Promise<ActionResult> {
  if (process.env.NODE_ENV==='development' && process.env.LOCAL_UI_PREVIEW==='1') return {error:'Bản xem trước chỉ sử dụng dữ liệu mẫu.'};
  const ticket = Number(form.get('id'));
  if (!Number.isSafeInteger(ticket) || ticket<=0) return {error:'Mã ticket không hợp lệ.'};
  const body = String(form.get('body') ?? '').trim();
  const file = form.get('image');
  const image = file instanceof File && file.size ? file : null;
  if ((!body && !image) || body.length>4000) return {error:'Nhập bình luận tối đa 4.000 ký tự hoặc đính kèm ảnh.'};
  if (image && image.size>TICKET_IMAGE_BYTES) return {error:'Ảnh phải nhỏ hơn hoặc bằng 3 MB.'};
  const extension = image ? detectImage(Buffer.from(await image.slice(0,12).arrayBuffer())) : null;
  if (image && !extension) return {error:'Chỉ hỗ trợ ảnh JPG, PNG hoặc WebP.'};

  const token = form.get('request_id');
  const id = typeof token==='string' && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(token) ? token.toLowerCase() : crypto.randomUUID();
  const db = await supabase();
  const {data:{user}} = await db.auth.getUser();
  if (!user) return {error:'Phiên đăng nhập đã hết hạn.'};
  const {data:existing} = await db.from('ticket_comments').select('id').eq('id',id).eq('ticket_id',ticket).eq('author_id',user.id).maybeSingle();
  if (existing) {
    revalidatePath('/');
    return {success:'Đã gửi trao đổi.'};
  }

  const bucket = db.storage.from(TICKET_IMAGE_BUCKET);
  const path = extension ? ticket+'/'+user.id+'/'+id+'.'+extension : null;
  let uploaded = false;
  if (image && extension && path) {
    const {error} = await bucket.upload(path,image,{contentType:TICKET_IMAGE_TYPES[extension],upsert:false});
    if (error && !('statusCode' in error && String(error.statusCode)==='409')) {
      console.error('Ticket image upload:',error.message);
      return {error:'Không thể tải ảnh lên. Kiểm tra quyền truy cập ticket và thử lại.'};
    }
    uploaded = !error;
  }
  const {error} = await db.rpc('post_ticket_comment',{p_ticket:ticket,p_id:id,p_body:body,p_extension:extension});
  if (error) {
    if (uploaded && path && error.code==='P0001') await bucket.remove([path]);
    if (error.code==='P0001') return {error:error.message};
    console.error('Ticket comment:',error.code,error.message);
    return {error:'Không thể gửi trao đổi. Vui lòng thử lại.'};
  }
  revalidatePath('/');
  return {success:'Đã gửi trao đổi.'};
}
