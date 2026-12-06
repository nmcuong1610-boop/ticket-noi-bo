import type {Metadata} from 'next';
import Link from 'next/link';
import {ClipboardList, Layers3, Plus} from 'lucide-react';
import {Badge} from '../ui';
import styles from './guide.module.css';

export const metadata: Metadata = {title: 'Design system | Điều phối'};

const sections = [
  ['mau-sac', 'Màu sắc'],
  ['chu-va-bo-cuc', 'Chữ và bố cục'],
  ['thanh-phan', 'Thành phần'],
  ['mau-ticket', 'Mẫu danh sách ticket'],
];

const colors = [
  ['--blue', 'Xanh chủ đạo'],
  ['--blue-hover', 'Xanh khi rê chuột'],
  ['--soft', 'Xanh nhạt'],
  ['--nav', 'Nền điều hướng'],
  ['--surface', 'Nền thẻ'],
  ['--bg', 'Nền trang'],
  ['--ink', 'Chữ chính'],
  ['--muted', 'Chữ phụ'],
  ['--line', 'Đường phân cách'],
];

export default function DesignSystem() {
  return (
    <div className={styles.guide}>
      <header className={styles.bar}>
        <div className={styles.identity}><span className="brand-icon"><Layers3 size={21} /></span><strong>Điều phối <span> / </span> Design system</strong></div>
        <Link className="button secondary" href="/">Về website</Link>
      </header>
      <div className={styles.layout}>
        <nav className={styles.index} aria-label="Mục lục design system">
          {sections.map(([id, label]) => <a key={id} href={'#' + id}>{label}</a>)}
        </nav>
        <main className={styles.content}>
          <section className={styles.hero}>
            <h1>Design system<br />Điều phối</h1>
            <p>Bộ quy chuẩn giao diện cho website quản lý công việc và ticket nội bộ.</p>
            <Layers3 className={styles.heroIcon} aria-hidden="true" />
          </section>
          <section id="mau-sac" className={styles.section}>
            <h2>Màu sắc</h2>
            <p>Dùng xanh cho thao tác chính, nền trắng cho nội dung và nền xanh nhạt để phân vùng.</p>
            <ul className={styles.swatches}>
              {colors.map(([token, label]) => (
                <li key={token} className="card">
                  <div className={styles.swatch} style={{backgroundColor: 'var(' + token + ')'}} />
                  <div><strong>{label}</strong><code>{token}</code></div>
                </li>
              ))}
            </ul>
          </section>
          <section id="chu-va-bo-cuc" className={styles.section}>
            <h2>Chữ và bố cục</h2>
            <div className={styles.pair}>
              <div className="card padded stack">
                <strong>Phân cấp chữ</strong>
                <div className={styles.headingSample}>Ticket của tôi</div>
                <div className={styles.subheadingSample}>Danh sách ticket</div>
                <p>Theo dõi yêu cầu đã gửi.</p>
                <small className="muted">Segoe UI · Nội dung 16 px · Nhãn 14 px</small>
              </div>
              <div className="card padded stack">
                <strong>Khoảng cách và bo góc</strong>
                <div className={styles.spacing}>
                  {[1, 2, 3, 4, 6, 8].map(step => <div key={step}><span style={{width: 'var(--space-' + step + ')'}} /><code>{step * 4} px</code></div>)}
                </div>
                <small className="muted">Dùng token bo góc riêng cho thẻ và điều khiển. Trên màn hình hẹp, biểu mẫu chuyển thành một cột.</small>
              </div>
            </div>
          </section>
          <section id="thanh-phan" className={styles.section}>
            <h2>Thành phần</h2>
            <div className={styles.pair}>
              <div className="card padded stack">
                <strong>Nút và trạng thái</strong>
                <div className={styles.row}>
                  <a className="button primary" href="#mau-ticket"><Plus size={17} /> Xem mẫu ticket</a>
                  <a className="button secondary" href="#mau-sac">Xem bảng màu</a>
                  <button className="button primary" disabled>Đã gửi</button>
                </div>
                <div className={styles.row}><Badge status="waiting" /><Badge status="working" /><Badge status="done" /></div>
                <p className="feedback success">Đã lưu kết quả xử lý.</p>
                <p className="feedback error">Vui lòng nhập tiêu đề ticket.</p>
              </div>
              <div className="card padded stack">
                <strong>Trường nhập liệu</strong>
                <label>Tiêu đề <input placeholder="Tóm tắt yêu cầu cần xử lý" /></label>
                <label>Phòng ban <select defaultValue=""><option value="" disabled>Chọn phòng ban</option><option>Công nghệ thông tin</option><option>Hành chính</option></select></label>
                <small className="muted">Dùng phím Tab để xem viền khi điều hướng bằng bàn phím.</small>
              </div>
            </div>
          </section>
          <section id="mau-ticket" className={styles.section}>
            <h2>Mẫu danh sách ticket</h2>
            <div className="card">
              <div className="card-head"><h3 className={styles.tableTitle}><ClipboardList size={19} /> Ticket của phòng ban</h3><span className="muted">2 ticket mẫu</span></div>
              <div className="table-scroll" tabIndex={0} role="region" aria-label="Bảng ticket mẫu">
                <table aria-label="Ticket mẫu">
                  <thead><tr><th scope="col">Ticket</th><th scope="col">Phòng ban</th><th scope="col">Trạng thái</th><th scope="col">Hạn xử lý</th></tr></thead>
                  <tbody>
                    <tr><td><span className="ticket-title"><small>#TK-0128</small>Cấp quyền thư mục dự án</span></td><td>Công nghệ thông tin</td><td><Badge status="working" /></td><td className="nowrap">08/12/2026</td></tr>
                    <tr><td><span className="ticket-title"><small>#TK-0127</small>Chuẩn bị phòng họp</span></td><td>Hành chính</td><td><Badge status="done" /></td><td className="nowrap">07/12/2026</td></tr>
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        </main>
      </div>
    </div>
  );
}
