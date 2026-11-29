-- Connect 2.0: trạng thái đã xem cho tin nhắn riêng.
-- Chạy sau 003_friend_system.sql và 023_open_direct_messages.sql.
-- Không thay đổi nội dung tin nhắn; chỉ người nhận được phép đánh dấu đã xem.

alter table public.direct_messages
  add column if not exists read_at timestamptz;

-- Chỉ cấp quyền cập nhật riêng cột read_at, không cấp quyền sửa/xóa nội dung.
grant update (read_at) on public.direct_messages to authenticated;

 drop policy if exists "direct_messages_mark_read_recipient" on public.direct_messages;
create policy "direct_messages_mark_read_recipient"
  on public.direct_messages
  for update to authenticated
  using (recipient_id = auth.uid() and read_at is null)
  with check (recipient_id = auth.uid() and read_at is not null);

create index if not exists direct_messages_unread_recipient_idx
  on public.direct_messages (recipient_id, created_at desc)
  where read_at is null;

comment on column public.direct_messages.read_at is
  'Thời điểm người nhận mở/đọc tin nhắn; chỉ người nhận được cập nhật.';
