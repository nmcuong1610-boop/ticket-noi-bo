import Link from 'next/link';
import {redirect} from 'next/navigation';
import {supabase} from '../../lib/supabase';
import {PasswordForm} from '../forms';
import {Brand} from '../ui';

export const dynamic = 'force-dynamic';

export default async function PasswordPage() {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) redirect('/');
  const client = await supabase();
  const {data:{user}} = await client.auth.getUser();
  if (!user) redirect('/?auth=expired');
  return <main className="auth-screen"><section className="auth-card">
    <Brand/><h1>Thiết lập mật khẩu</h1><p className="muted">Đặt mật khẩu cho tài khoản {user.email}.</p>
    <PasswordForm/><Link href="/">Về trang chính</Link>
  </section></main>;
}
