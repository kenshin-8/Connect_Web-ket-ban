# Đợt tăng cường: pháp lý, xóa tài khoản, Realtime, CSP, SEO

## Thêm mới
- `terms.html`, `privacy.html`, `community-rules.html` (bản khung cần chủ dự án điền và luật sư rà soát); liên kết ở chân trang, ô đồng ý + xác nhận tuổi khi đăng ký.
- Edge Function `supabase/functions/delete-account` + biểu mẫu xóa tài khoản (nhập lại mật khẩu, gõ cụm xác nhận) + hàm `account_storage_objects` để dọn Storage.
- Migration `022_security_hardening_2.sql`: Realtime Authorization cho `voice-room-*` và `match-call-*`; giới hạn 3 tin/email/giờ cho form liên hệ; báo cáo tin nhắn riêng (`direct_message`) kèm bản chụp nội dung.
- Nút *Báo cáo* tin nhắn cũng có trong khung chat Soul Match (`match.html` nạp thêm `css/safety.css`).
- `js/ice-config.js`: nơi cấu hình STUN/TURN dùng chung.
- `supabase/optional/admin_mfa.sql`: tùy chọn bắt buộc MFA cho admin.
- CSP (meta) và `referrer` trên mọi trang; bỏ CDN dự phòng unpkg cho Three.js.
- SEO/PWA: meta description còn thiếu, Open Graph/canonical (cần `npm run set-site-url`), `robots.txt`, `sitemap.xml`, `manifest.webmanifest`, `404.html`, `noindex` cho trang cần đăng nhập.
- Trợ năng: liên kết "Bỏ qua đến nội dung chính".
- Mật khẩu tối thiểu 10 ký tự, gồm chữ và số.
- `scripts/build.mjs` (minify tùy chọn), `scripts/set-site-url.mjs`, `.github/workflows/ci.yml`; `check-project.mjs` kiểm thêm CSP/meta/inline script/kênh private/service-role.

## Nhắn tin không cần kết bạn (migration 023)
- `can_send_direct_message`: gửi được nếu không chặn nhau và (người nhận để hồ sơ hiển thị, hoặc bạn bè/ghép đôi, hoặc người nhận đã nhắn trước). Đọc tin chỉ cần không chặn nhau. Gọi thoại giữ nguyên quy tắc cũ.
- Chống spam ở DB: 20 tin/phút; 15 người lạ mới/24 giờ.
- Nút *💬 Nhắn tin* ở `public-profile.html` và thẻ thành viên ở `discover.html` (mở `friends.html?with=<id>`).

## Dọn dẹp
- Xóa `supabase/migrations/20261117_soul_likes.sql` (trùng `archive/` và `001_schema.sql`).
- README: thêm migration 021–022, sửa mục đánh số trùng.

## Chưa làm / cần xác nhận
- Chưa chạy được trên Supabase hoặc trình duyệt thật trong phiên này: cần kiểm thử Realtime private, xóa tài khoản, CSP bằng staging.
- Chưa gộp/dọn CSS (503 `!important`); cần kiểm tra giao diện bằng mắt khi gộp.
- Chưa có Sentry/theo dõi lỗi, captcha cho form liên hệ, giao diện đăng ký MFA, gọi video.
