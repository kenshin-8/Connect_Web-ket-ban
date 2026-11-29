-- Connect (TÙY CHỌN): bắt buộc xác thực hai yếu tố (MFA, aal2) cho quản trị viên.
-- Chạy SAU: 012_admin_moderation.sql và 020_admin_dashboard.sql.
--
-- CẢNH BÁO: sau khi chạy, admin chưa đăng ký MFA sẽ KHÔNG dùng được trang quản trị.
-- Trước khi chạy hãy:
--   1. Bật MFA (TOTP) trong Dashboard → Authentication → Multi-Factor.
--   2. Đăng ký TOTP cho từng tài khoản admin (cần thêm giao diện đăng ký MFA hoặc dùng supabase.auth.mfa.enroll),
--      đăng nhập lại và xác minh để phiên đạt aal2.
--   3. Thử trên dự án staging.
-- Để tắt: tạo lại hàm is_admin() như bản gốc ở 012_admin_moderation.sql.

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null
     and coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
     and exists (select 1 from public.admins where user_id = auth.uid());
$$;
revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;
