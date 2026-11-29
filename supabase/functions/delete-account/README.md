# delete-account

Edge Function xóa tài khoản người dùng đang đăng nhập (xác thực lại bằng mật khẩu).

```bash
supabase functions deploy delete-account
# tùy chọn: giới hạn nguồn gốc được phép gọi
supabase secrets set ALLOWED_ORIGINS="https://ten-mien-cua-ban.com"
```

Yêu cầu đã chạy `supabase/migrations/022_security_hardening_2.sql` (hàm `account_storage_objects`).
Các bảng tham chiếu `auth.users` đều dùng `ON DELETE CASCADE` nên dữ liệu liên quan tự bị xóa.
**Hãy thử trên dự án staging trước**, bao gồm kiểm tra không còn dữ liệu cá nhân sót lại.
