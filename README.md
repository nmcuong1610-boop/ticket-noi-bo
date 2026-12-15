# Điều phối

Điều phối quản lý công việc nội bộ giữa các phòng ban. Ứng dụng hỗ trợ tạo và nhận ticket, cập nhật kết quả cho người gửi và duyệt điểm KPI theo tháng.

## Chạy trên máy

Yêu cầu Node.js 24 và một dự án Supabase. Có thể chạy Supabase trên máy bằng CLI và Docker.

```sh
npm ci
cp .env.example .env.local
npm run dev
```

Trên PowerShell, dùng `Copy-Item .env.example .env.local` để sao chép cấu hình. Mở [localhost:3000](http://localhost:3000).

Để duyệt giao diện với dữ liệu mẫu trước khi nối Supabase, chạy `$env:LOCAL_UI_PREVIEW='1'; npm run dev` trong PowerShell. Chọn vai trò trên thanh **Xem trước local**. Chế độ này chỉ dùng để xem và chỉ có hiệu lực với máy chủ phát triển. Khi muốn kiểm thử với Supabase thật, dừng máy chủ, chạy `Remove-Item Env:LOCAL_UI_PREVIEW`, rồi khởi động lại.

Điền ba biến trong `.env.local` từ dự án Supabase tương ứng. Dùng khóa publishable cho `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. Dùng khóa secret cho `SUPABASE_SECRET_KEY` và giữ khóa này ở phía máy chủ. Với Supabase cục bộ, dùng khóa anon và service_role nếu CLI hiển thị loại khóa cũ.

## Thiết lập Supabase

1. Chạy `supabase start` và `supabase migration up --local` cho cơ sở dữ liệu cục bộ. Với dự án từ xa, dùng `supabase link --project-ref <project-ref>` rồi `supabase db push` để áp dụng migration. Mỗi môi trường sử dụng dự án riêng.
2. Trong **Authentication → Sign In / Providers**, tắt đăng ký công khai và giữ phương thức email/mật khẩu. Trong **URL Configuration**, đặt **Site URL** thành URL chính xác của ứng dụng trong môi trường đó. Với Supabase cục bộ, cấu hình này có sẵn trong `supabase/config.toml`.
3. Trong **Authentication → Email Templates**, cấu hình **Invite user** từ `supabase/templates/invite.html` và **Reset password** từ `supabase/templates/recovery.html`. Với môi trường từ xa, cấu hình SMTP để gửi thư đến địa chỉ nhân viên. [Mẫu email Supabase](https://supabase.com/docs/guides/auth/auth-email-templates) · [Cấu hình SMTP](https://supabase.com/docs/guides/auth/auth-smtp)
4. Trong **Authentication → Users**, tạo tài khoản đầu tiên bằng email và mật khẩu mạnh, bật xác nhận email tự động cho tài khoản này. Chạy SQL sau trong SQL Editor sau khi thay email và tên bằng dữ liệu thực.

```sql
insert into public.profiles (id, email, name, role)
select id, email, 'Tên quản trị viên', 'admin'
from auth.users
where lower(email) = lower('admin@congty.vn')
returning id;
```

5. Đăng nhập bằng tài khoản quản trị. Tạo phòng ban, sau đó gửi lời mời cho quản lý, nhân viên tạo ticket và nhân viên xử lý. Người được mời mở email để đặt mật khẩu. Nếu dùng Supabase cục bộ, có thể xem thư trong Mailpit theo URL từ `supabase status`.

## Triển khai Vercel

1. Đưa mã nguồn lên kho Git của tổ chức và nhập kho vào Vercel. Chọn **Next.js**, Node.js 24 và lệnh cài đặt `npm ci`.
2. Khai báo ba biến trong `.env.example` cho **Preview**, trỏ vào Supabase kiểm thử. Dùng URL ổn định của nhánh Preview làm **Site URL** trong dự án Supabase đó để liên kết mời mở đúng ứng dụng.
3. Thực hiện kiểm thử nghiệm thu dưới đây trên Preview. Sau khi đạt, khai báo ba biến cho **Production** với Supabase Production đã chạy migration, cấu hình SMTP và mẫu email. Đặt **Site URL** thành tên miền Production và deploy lại nếu vừa thay đổi biến môi trường.
4. Trên URL Production, đăng nhập bằng tài khoản quản trị đã khởi tạo và chạy luồng chính bằng dữ liệu kiểm tra được phép sử dụng. Xem Vercel Runtime Logs và Supabase Logs nếu gửi lời mời, đăng nhập hoặc cập nhật thất bại.

[Môi trường triển khai Vercel](https://vercel.com/docs/deployments/environments) · [Biến môi trường Vercel](https://vercel.com/docs/environment-variables/managing-environment-variables)

## Kiểm thử nghiệm thu

- Chạy `npm run typecheck` và `npm run build`.
- Tạo hai phòng ban và mời đủ ba vai trò. Gán mỗi nhân viên một phòng ban, dùng cùng tài khoản để gửi ticket sang phòng kia và nhận ticket được gửi về phòng mình. Kiểm tra các nhóm **Tôi đã gửi**, **Hàng chờ phòng tôi** và **Tôi xử lý**. Trong **Tài khoản**, cấm một nhân viên thử nghiệm với lý do, xác nhận phiên đang mở mất quyền truy cập, rồi gỡ cấm và kiểm tra lịch sử.
- Gửi một ticket và mở hàng chờ trong hai phiên độc lập. Bấm nhận đồng thời. Chỉ một phiên được nhận và tạo căn cứ KPI. Hoàn tất bằng người đã nhận rồi thử gửi lại. Lịch sử hoàn tất, kết quả chờ duyệt và thông báo chỉ xuất hiện một lần.
- Giữ trang chi tiết mở trong phiên người tạo khi người xử lý hoàn tất. Xác nhận kết quả xuất hiện, sau đó thử ngắt mạng rồi kết nối lại. Đăng xuất và đăng nhập lại để xác nhận thông báo chưa đọc vẫn còn.
- Kiểm tra báo cáo theo tháng của hạn đã khóa. Tỷ lệ hoàn thành bằng số đã duyệt tại mốc chốt chia số đến hạn có căn cứ. Tỷ lệ đúng hạn bằng số nộp đúng hạn đã duyệt chia số đã duyệt. Mẫu số 0 hiển thị N/A. Xác nhận duyệt tại hoặc sau 00:00 ngày đầu tháng sau theo giờ Việt Nam vẫn cập nhật ticket và giữ nguyên báo cáo kỳ cũ.
- Kiểm tra hiển thị trễ dưới 1 phút và trễ nhiều ngày ở trang ticket và danh sách duyệt. Khi quản trị viên hoàn tất thay người đã nhận, kết quả KPI thuộc về người chịu trách nhiệm đã khóa.
- Trong **Trao đổi**, gửi một bình luận và một ảnh JPG, PNG hoặc WebP tối đa 3 MB. Xác nhận người có quyền thấy nội dung trong ticket, ảnh tải được, còn phiên sai quyền và phiên chưa đăng nhập không mở được URL ảnh.
- Dùng màn hình nhỏ để kiểm tra đăng nhập, gửi ticket, nhận ticket, nhập kết quả và duyệt điểm.

Lệnh cấm có hiệu lực đến khi quản trị viên gỡ cấm. Ticket dở dang vẫn thuộc người đã nhận và có thể tiếp tục xử lý sau khi gỡ cấm. Đổi vai trò hoặc phòng ban của người đang giữ ticket chỉ thực hiện được sau khi ticket hoàn tất.

Tài khoản nhân viên cũ chưa có phòng ban vẫn gửi yêu cầu và theo dõi ticket đã gửi. Quản trị viên gán phòng ban trong **Tài khoản** để mở hàng chờ nhận việc. Với yêu cầu gửi đến chính phòng mình, nhân viên khác trong phòng có thể nhận ticket.

Mỗi nhân viên được cấp tự động một mã riêng theo dạng `NV-00001`. Mã xuất hiện trong **Tài khoản** và trên thanh đầu trang khi nhân viên đăng nhập. Mã gắn với tài khoản khi đổi phòng ban hoặc vai trò.

## Design system

Mở `/design-system` trong ứng dụng để xem bảng màu, kiểu chữ, khoảng cách, nút, trường nhập liệu, trạng thái và mẫu danh sách ticket. Các biến dùng chung nằm trong `app/tokens.css`. Tái sử dụng các lớp thành phần trong `app/style.css` và thành phần `Badge` trong `app/ui.tsx` khi xây dựng màn hình mới.
