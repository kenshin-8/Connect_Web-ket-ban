# Connect 2.2 — chat receipts & mobile QA

## Thay đổi trong mã nguồn

- Bổ sung trạng thái `Đã gửi` / `Đã xem` cho tin nhắn riêng trên trang Bạn bè (`friends.html`), đồng bộ với chat 1-1 ở Soul Match.
- Khi mở hội thoại, client yêu cầu đánh dấu các tin nhắn đến chưa đọc. Timestamp có thẩm quyền vẫn do trigger PostgreSQL ở migration 026 tạo.
- Khi nhận tin nhắn mới trong hội thoại đang mở, client yêu cầu đánh dấu đã xem.
- Lắng nghe sự kiện UPDATE để cập nhật trạng thái đã xem của tin nhắn do tài khoản hiện tại gửi.
- Bổ sung kiểm tra tránh render dữ liệu hội thoại cũ nếu người dùng chuyển sang hội thoại khác trong lúc request đang chạy.

## Điều kiện cần có

- Supabase đã áp dụng migration 025 và 026.
- Realtime publication có bảng `direct_messages` (đã được cấu hình ở migration nền tảng).
- RLS cho phép các thành viên hợp lệ đọc đúng các tin nhắn trong cuộc hội thoại.

## Kiểm thử đề nghị trên staging

1. Tạo hai tài khoản A và B, mở hai trình duyệt riêng.
2. A gửi tin cho B; A thấy `Đã gửi`.
3. B mở hội thoại; A phải nhận cập nhật `Đã xem`.
4. B không mở hội thoại; tin mới không được đánh dấu đã xem.
5. Thử chuyển nhanh giữa hai hội thoại; tin nhắn không được render nhầm vào cuộc trò chuyện khác.
6. Thử tài khoản C không liên quan; C không đọc được tin nhắn A–B.

## Giới hạn xác nhận

Đây là thay đổi mã nguồn phía client và ghi chú kiểm thử. Chưa chạy được kiểm thử trình duyệt hoặc Supabase staging trong môi trường đóng gói này. Không áp dụng migration mới trong phiên bản 2.2; migration 025/026 vẫn là điều kiện tiên quyết.
