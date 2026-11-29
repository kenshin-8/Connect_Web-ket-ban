# Connect 2.0 — kế hoạch nâng cấp và trạng thái bàn giao

## Nguyên tắc

- Giữ HTML/CSS/JavaScript thuần và Supabase hiện có; không viết lại toàn bộ.
- Giữ các trang, bảng và tính năng hiện tại; thay đổi schema chỉ qua migration mới.
- Chỉ dùng publishable/anon key ở trình duyệt. Secret/service-role key chỉ ở môi trường máy chủ.
- Chạy migration trên staging, sao lưu trước khi cập nhật production.

## Ưu tiên triển khai

| Ưu tiên | Hạng mục | Đã làm trong gói 2.0 | Việc còn cần chủ dự án / staging |
|---|---|---|---|
| P0 | Security | Loại migration trùng; bổ sung HTTP security headers mẫu; thêm quyền đọc trạng thái chat theo cột | Kiểm thử RLS bằng nhiều vai trò; bật MFA; cấu hình SMTP/Confirm Email; kiểm tra Storage; hoàn thiện xóa tài khoản; cấu hình TURN |
| P1 | Chat | Thêm `read_at`, cập nhật trạng thái đã xem cho chat 1-1; responsive cho cửa sổ chat | Chạy migration 025; kiểm thử hai tài khoản; triển khai upload ảnh/file, chỉnh sửa/thu hồi tin nhắn sau khi thiết kế chính sách lưu trữ và kiểm duyệt |
| P1 | Mobile | Thêm lớp CSS responsive, safe-area, focus-visible, reduced-motion trên toàn bộ trang | Kiểm thử trực tiếp trên iOS/Android và các kích thước màn hình phổ biến |
| P1 | Soul Match | Giữ nguyên luồng Soul Like và bảng `soul_likes`; migration trùng được loại khỏi danh sách chạy | Kiểm tra độ chính xác dữ liệu hồ sơ/quiz, chống lạm dụng lượt thích, chất lượng xếp hạng trên dữ liệu thật trước khi thêm AI |
| P2 | Universe | Bảo toàn các trang và module Universe/Avatar 3D hiện tại; không thay engine đồ họa | Kiểm thử tải, đồng bộ presence, giới hạn số avatar, hiệu năng GPU/mobile; TURN nếu bổ sung voice/video trong thế giới ảo |

## Các bước phát hành

1. Tạo Supabase staging và sao lưu production.
2. Chạy các migration hiện có còn thiếu theo README, sau đó chạy `025_direct_message_read_receipts.sql`.
3. Tạo hai tài khoản staging; kiểm tra quyền đọc/gửi/đánh dấu đã xem tin nhắn, chặn người dùng, báo cáo, admin và Realtime.
4. Kiểm thử các trang trên viewport 320, 375, 768, 1024 và desktop; kiểm tra giảm chuyển động.
5. Cấu hình domain thật bằng `npm run set-site-url -- https://domain-cua-ban`.
6. Cấu hình các HTTP headers tương đương `_headers` nếu hosting không hỗ trợ định dạng Netlify/Cloudflare Pages.
7. Chạy `npm ci`, `npm run check`, `npm test`; sau đó mới triển khai production.

## Phạm vi xác nhận

Gói này đã được kiểm tra cú pháp JavaScript, ID HTML, đường dẫn tài nguyên nội bộ và quy ước tên migration bằng `npm run check`. Kiểm thử Playwright và build minify chưa chạy được trong môi trường đóng gói do không tải được dependencies từ npm registry. Chưa có quyền truy cập Supabase staging/production nên không tuyên bố đã xác nhận RLS, Realtime, email, TURN hoặc các luồng tài khoản trên máy chủ thật.

## Bổ sung Connect 2.1

- Migration 026 gia cố read receipt theo một chiều, timestamp do PostgreSQL tạo.
- Kiểm tra tĩnh đã được mở rộng để xác nhận các điều kiện của migration 026.
- Chưa chạy Playwright hoặc migration trên Supabase staging; không xem đây là xác nhận runtime.
