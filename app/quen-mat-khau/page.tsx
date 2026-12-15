import type {Metadata} from 'next';
import Link from 'next/link';
import {RecoveryForm} from '../forms';
import {Brand} from '../ui';

export const metadata:Metadata = {title:'Quên mật khẩu | Điều phối',referrer:'no-referrer'};

export default async function RecoveryPage({searchParams}:{searchParams:Promise<{token_hash?:string|string[]}>}) {
  const {token_hash} = await searchParams;
  const token = typeof token_hash==='string' ? token_hash : undefined;
  return <main className="auth-screen"><section className="auth-card">
    <Brand/><h1>{token?'Đặt lại mật khẩu':'Quên mật khẩu'}</h1>
    <p className="muted">{token?'Xác nhận để tiếp tục đặt mật khẩu mới.':'Nhập email công việc để nhận liên kết đặt lại mật khẩu.'}</p>
    <RecoveryForm key={token ? 'confirm' : 'request'} token={token}/>
    {token && <Link href="/quen-mat-khau">Yêu cầu liên kết mới</Link>}
    <Link href="/">Về trang đăng nhập</Link>
  </section></main>;
}
