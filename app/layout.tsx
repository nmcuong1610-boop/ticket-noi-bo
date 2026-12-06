import type { Metadata } from 'next';
import './style.css';
export const metadata: Metadata = {title: 'Điều phối | Quản lý công việc', description:'Hệ thống quản lý ticket nội bộ'};
export default function Layout({children}: Readonly<{children:React.ReactNode}>) {
  return <html lang="vi"><body>{children}</body></html>;
}
