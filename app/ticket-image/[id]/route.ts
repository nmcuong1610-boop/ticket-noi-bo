import {supabase} from '../../../lib/supabase';
import {TICKET_IMAGE_BUCKET,TICKET_IMAGE_TYPES,type TicketImageExtension} from '../../../lib/ticket-images';

const notFound = () => new Response(null,{status:404,headers:{'Cache-Control':'private, no-store'}});
export async function GET(_:Request,{params}:{params:Promise<{id:string}>}) {
  const {id} = await params;
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) return notFound();
  const db = await supabase();
  const {data:comment,error} = await db.from('ticket_comments').select('image_path').eq('id',id).maybeSingle();
  if (error || !comment?.image_path) return notFound();

  const extension = comment.image_path.split('.').at(-1) as TicketImageExtension;
  if (!Object.hasOwn(TICKET_IMAGE_TYPES,extension)) return notFound();
  const {data:image,error:storageError} = await db.storage.from(TICKET_IMAGE_BUCKET).download(comment.image_path);
  if (storageError || !image) return notFound();
  return new Response(image,{headers:{
    'Content-Type':TICKET_IMAGE_TYPES[extension],
    'Cache-Control':'private, no-store',
    'Content-Security-Policy':"default-src 'none'; sandbox",
    'X-Content-Type-Options':'nosniff',
  }});
}
