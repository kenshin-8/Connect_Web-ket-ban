# Connect — kiểm tra và cập nhật mã nguồn

## Phạm vi đã kiểm tra

- Đọc README, tài liệu phát triển, ghi chú sửa lỗi và nhật ký cập nhật.
- Kiểm kê các trang HTML, module JavaScript, CSS và migration Supabase.
- Chạy kiểm tra cú pháp JavaScript bằng Node.js.
- Kiểm tra ID HTML trùng và tham chiếu tài nguyên nội bộ.
- Rà soát các điểm liên quan đến RLS, quản trị, xác minh email, báo cáo nội dung và WebRTC.

## Thay đổi trong gói này

1. Loại bỏ `supabase/migrations/20261117_soul_likes.sql` khỏi thư mục migration đang chạy. Nội dung này trùng byte-for-byte với `supabase/archive/20261117_soul_likes.sql` và bảng/chính sách `soul_likes` đã có trong `001_schema.sql`. Bản archive được giữ nguyên để tra cứu.
2. Thêm `scripts/check-project.mjs` và lệnh `npm test` để lặp lại các kiểm tra tĩnh cơ bản.
3. Bổ sung hướng dẫn chạy kiểm tra vào README.

## Kết quả kiểm tra tĩnh

Kết quả tại thời điểm đóng gói:

- 44 tệp JavaScript/MJS: cú pháp đạt.
- 15 trang HTML: không phát hiện ID trùng.
- 424 tham chiếu tài nguyên nội bộ: không phát hiện đường dẫn thiếu.
- 22 migration (001–022): tất cả theo quy ước `NNN_name.sql`.

## Các việc chưa thể xác nhận bằng gói mã nguồn

- RLS và quyền truy cập cần được kiểm thử bằng nhiều tài khoản thực trên một Supabase staging. Không có quyền truy cập dự án staging trong phiên này.
- Bật Confirm email, SMTP, Site URL và Redirect URLs phải cấu hình trong Supabase Dashboard.
- Cần TURN server và thông tin cấu hình phù hợp để kiểm thử WebRTC qua mạng di động, NAT đối xứng và mạng doanh nghiệp. Hiện cấu hình client mới khai báo STUN công cộng.
- Kênh broadcast phòng thoại và cuộc gọi 1-1 cần được chuyển sang private channel có Realtime Authorization; không thể coi trường `from` trong payload là xác thực.
- `content_reports` hiện chỉ hỗ trợ moment, bình luận moment, bài/bình luận cộng đồng và hồ sơ/bài hồ sơ; chưa hỗ trợ báo cáo tin nhắn riêng.
- Trang cài đặt đã giải thích rằng xóa tài khoản cần Edge Function/API phía máy chủ, nhưng chưa có luồng xóa hoàn chỉnh.
- Chưa có xác nhận độ tuổi, trang Điều khoản/Chính sách quyền riêng tư/Quy tắc cộng đồng hoàn chỉnh. Các nội dung này cần chủ dự án xác định chính sách và yêu cầu pháp lý áp dụng, không nên tự điền điều khoản giả định.
- Chưa có chính sách MFA/assurance-level bắt buộc cho admin trong mã được kiểm tra.

## Cảnh báo vận hành

Không chạy migration trên production chỉ vì bộ kiểm tra tĩnh đạt. Trước khi áp dụng migration mới, sao lưu database, thử trên staging và xác nhận các luồng đăng nhập, hồ sơ, bạn bè, tin nhắn, báo cáo, admin, avatar và thoại bằng các tài khoản có vai trò khác nhau.

## Connect 2.0 — nâng cấp trong gói này

- Loại bản migration Soul Likes trùng byte khỏi `supabase/migrations/`; giữ nguyên bản tham khảo vốn có trong `supabase/archive/` để bộ migration chỉ chạy một lần.
- Đồng bộ hướng dẫn README đến migration 024 và 025.
- Bổ sung migration `025_direct_message_read_receipts.sql`: người nhận được cập nhật duy nhất cột `read_at`; không cấp quyền sửa nội dung tin nhắn. Cần áp dụng migration này trên Supabase trước khi dùng trạng thái đã xem.
- Nâng cấp chat 1-1 để đánh dấu tin nhắn đã xem khi mở cuộc trò chuyện và hiển thị trạng thái “Đã gửi/Đã xem”.
- Bổ sung lớp responsive bảo toàn phong cách cosmic hiện tại, safe-area trên điện thoại, focus-visible và reduced-motion.
- Thêm `_headers` mẫu cho host hỗ trợ định dạng Netlify/Cloudflare Pages để bật các HTTP security headers cơ bản. Nếu host không hỗ trợ `_headers`, cần cấu hình các header tương đương tại hosting/CDN.

### Kiểm chứng còn cần thực hiện

- Chạy migration 025 trên Supabase staging và kiểm tra hai tài khoản: người nhận có thể đánh dấu đã xem; người gửi không thể tự thay đổi `read_at`; không ai có thể sửa nội dung tin nhắn qua quyền cập nhật cột.
- Kiểm thử thực tế chat, gọi thoại, Soul Match và Universe bằng hai tài khoản; kiểm thử viewport 320px, 375px, 768px và desktop.
- Cấu hình domain thật bằng `npm run set-site-url -- https://ten-mien-cua-ban.com`; placeholder domain vẫn được giữ trong gói vì chưa có tên miền do chủ dự án cung cấp.
- Không thể xác nhận chính sách RLS, SMTP, MFA, TURN, quyền Storage hoặc hiệu năng production chỉ bằng mã nguồn tĩnh.

## Connect 2.1 — gia cố trạng thái đã xem

- Thêm migration `026_read_receipt_immutability.sql` sau migration 025.
- PostgreSQL tự tạo `read_at` bằng `statement_timestamp()`; timestamp client gửi lên bị bỏ qua.
- Chặn việc xóa hoặc thay đổi trạng thái đã xem sau khi đã được ghi nhận.
- Bổ sung kiểm tra tĩnh để bảo đảm migration 026 giữ các điều kiện trên.
- Cập nhật README và số lượng migration lên 026.

### Kết quả kiểm chứng trong môi trường đóng gói

- `node scripts/check-project.mjs`: PASS (54 JS/MJS, 19 HTML, 560 tham chiếu tài nguyên, 26 migration).
- `npm test`: CHƯA CHẠY ĐƯỢC vì Playwright chưa được cài trong môi trường đóng gói (`unknown command 'test'`). Cần chạy `npm ci` trên máy phát triển có kết nối npm registry.
- Migration 026 chưa được thực thi trên Supabase; phải chạy trên staging và kiểm tra với hai tài khoản trước production.


## Connect 2.2 — đồng bộ trạng thái đã xem trên trang Bạn bè

- Trang Bạn bè trước đây chỉ tải `id, sender_id, recipient_id, body, created_at`, không đọc `read_at` và không đánh dấu tin nhắn đến là đã xem. Vì vậy trạng thái đã xem chưa nhất quán giữa chat Bạn bè và chat Soul Match.
- Bổ sung đọc `read_at`, đánh dấu tin nhắn đến khi mở hội thoại, xử lý tin nhắn đến trong hội thoại đang mở và cập nhật UI khi nhận sự kiện UPDATE.
- Bổ sung kiểm tra trạng thái hội thoại hiện hành sau request bất đồng bộ để tránh render dữ liệu vào sai hội thoại.
- Không thêm migration; yêu cầu migration 025/026 đã có trên Supabase.
- Chưa chạy kiểm thử trình duyệt hoặc staging; cần thực hiện kịch bản hai tài khoản trong `docs/CONNECT_2.2_CHAT_MOBILE.md`.
