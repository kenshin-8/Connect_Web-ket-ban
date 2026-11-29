-- Connect: cho phép nhắn tin giữa hai thành viên KHÔNG cần kết bạn.
-- Chạy SAU: 018_match_chat.sql và 022_security_hardening_2.sql. Chạy lại an toàn.
--
-- Quy tắc mới:
--   * GỬI tin nhắn: được nếu không bên nào chặn bên kia VÀ (người nhận đang để hồ sơ hiển thị,
--     hoặc hai người là bạn bè/đã ghép đôi, hoặc người nhận đã từng nhắn cho người gửi).
--   * ĐỌC tin nhắn: hai người trong cuộc đọc được miễn là không chặn nhau.
--   * Gọi thoại 1-1 VẪN chỉ dành cho bạn bè/cặp ghép đôi (can_direct_message giữ nguyên).
--   * Chống spam: tối đa 20 tin/phút và tối đa 15 người lạ MỚI được nhắn tới mỗi 24 giờ.
--
-- Để quay lại kiểu cũ (chỉ bạn bè/ghép đôi): chạy lại 018_match_chat.sql.

create or replace function public.can_send_direct_message(a uuid, b uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select a is not null and b is not null and a <> b
     and not public.is_blocked_between(a, b)
     and (
       public.can_direct_message(a, b)
       or exists (select 1 from public.profiles p where p.id = b and p.is_visible = true)
       or exists (select 1 from public.direct_messages m where m.sender_id = b and m.recipient_id = a)
     );
$$;
revoke all on function public.can_send_direct_message(uuid, uuid) from public, anon;
grant execute on function public.can_send_direct_message(uuid, uuid) to authenticated;

drop policy if exists "direct_messages_read_friends" on public.direct_messages;
create policy "direct_messages_read_friends" on public.direct_messages
  for select to authenticated using (
    (sender_id = auth.uid() or recipient_id = auth.uid())
    and not public.is_blocked_between(sender_id, recipient_id)
  );

drop policy if exists "direct_messages_send_to_friends" on public.direct_messages;
create policy "direct_messages_send_to_friends" on public.direct_messages
  for insert to authenticated with check (
    sender_id = auth.uid()
    and recipient_id <> auth.uid()
    and public.can_send_direct_message(sender_id, recipient_id)
  );

-- ---------- Chống spam ----------
create index if not exists direct_messages_sender_created_idx
  on public.direct_messages (sender_id, created_at desc);

create or replace function public.direct_messages_flood_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_new_strangers integer;
begin
  if (select count(*) from public.direct_messages
       where sender_id = new.sender_id and created_at > now() - interval '1 minute') >= 20 then
    raise exception 'Bạn gửi tin quá nhanh. Hãy chậm lại một chút.' using errcode = 'P0001';
  end if;

  -- Liên hệ lần đầu với người lạ (không bạn bè/ghép đôi, chưa có tin qua lại).
  if not public.can_direct_message(new.sender_id, new.recipient_id)
     and not exists (select 1 from public.direct_messages m
                      where (m.sender_id = new.sender_id and m.recipient_id = new.recipient_id)
                         or (m.sender_id = new.recipient_id and m.recipient_id = new.sender_id)) then
    select count(distinct m.recipient_id) into v_new_strangers
      from public.direct_messages m
     where m.sender_id = new.sender_id
       and m.created_at > now() - interval '24 hours'
       and not public.can_direct_message(m.sender_id, m.recipient_id)
       and not exists (select 1 from public.direct_messages r
                        where r.sender_id = m.recipient_id and r.recipient_id = m.sender_id);
    if v_new_strangers >= 15 then
      raise exception 'Hôm nay bạn đã nhắn tới nhiều người mới. Hãy thử lại vào ngày mai.' using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists direct_messages_flood_guard_trg on public.direct_messages;
create trigger direct_messages_flood_guard_trg
  before insert on public.direct_messages
  for each row execute function public.direct_messages_flood_guard();
