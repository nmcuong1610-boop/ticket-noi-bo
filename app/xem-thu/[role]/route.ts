import {NextResponse} from 'next/server';
import {notFound} from 'next/navigation';
import {roles} from '../../../lib/model';

export async function GET(_request:Request,{params}:{params:Promise<{role:string}>}) {
  const {role} = await params;
  if (process.env.NODE_ENV!=='development' || process.env.LOCAL_UI_PREVIEW!=='1' || !Object.hasOwn(roles,role)) notFound();
  const response = new NextResponse(null,{status:303,headers:{Location:'/'}});
  response.cookies.set('ticket-preview-role',role,{httpOnly:true,sameSite:'lax',path:'/'});
  return response;
}
