import {NextRequest, NextResponse} from 'next/server';
import {supabase} from '../../../lib/supabase';

export async function GET(request:NextRequest) {
  const token_hash = request.nextUrl.searchParams.get('token_hash');
  if (token_hash && process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) {
    const client = await supabase();
    const {error} = await client.auth.verifyOtp({token_hash,type:'invite'});
    if (!error) return NextResponse.redirect(new URL('/thiet-lap-mat-khau',request.url));
  }
  return NextResponse.redirect(new URL('/?auth=expired',request.url));
}
