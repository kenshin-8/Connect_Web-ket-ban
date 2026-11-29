-- Connect 2.1: bảo vệ trạng thái đã xem khỏi việc đặt lại hoặc giả mạo thời điểm.
-- Chạy sau 025_direct_message_read_receipts.sql.
-- Không thay đổi dữ liệu tin nhắn hiện có.

create or replace function public.guard_direct_message_read_receipt()
returns trigger
language plpgsql
set search_path = pg_catalog
as $$
begin
  -- Chỉ cho phép chuyển một chiều: chưa đọc -> đã đọc.
  if old.read_at is not null then
    raise exception 'Trạng thái đã xem không thể thay đổi hoặc đặt lại.'
      using errcode = '42501';
  end if;

  if new.read_at is null then
    raise exception 'Trạng thái đã xem phải có thời điểm hợp lệ.'
      using errcode = '23514';
  end if;

  -- Không tin timestamp do client gửi lên; máy chủ tự ghi thời điểm.
  new.read_at := statement_timestamp();
  return new;
end;
$$;

revoke all on function public.guard_direct_message_read_receipt() from public, anon, authenticated;

drop trigger if exists direct_message_read_receipt_guard on public.direct_messages;
create trigger direct_message_read_receipt_guard
  before update of read_at on public.direct_messages
  for each row
  when (old.read_at is distinct from new.read_at)
  execute function public.guard_direct_message_read_receipt();

comment on function public.guard_direct_message_read_receipt() is
  'Enforces one-way read receipt transition and server-generated timestamp.';
