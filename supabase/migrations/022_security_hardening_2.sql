-- Connect: đợt tăng cường bảo mật số 2.
-- Chạy SAU: 018_match_chat.sql và 019_voice_room_capacity.sql.
-- Có thể chạy lại an toàn; không xóa dữ liệu.
--
-- Nội dung:
--   1. Realtime Authorization cho kênh riêng tư: phòng thoại (voice-room-<uuid>)
--      và cuộc gọi 1-1 (match-call-<uuid>).
--   2. Form liên hệ: giới hạn tối đa 3 tin / email / giờ (bổ sung cho 010).
--   3. Báo cáo tin nhắn riêng (direct_message) kèm bản chụp nội dung cho quản trị viên.

-- =====================================================================
-- 1. REALTIME AUTHORIZATION (kênh private)
-- =====================================================================
-- Client phải mở kênh bằng supabase.channel(name, { config: { private: true } }).
-- Chính sách chỉ áp dụng cho kênh private. Để chặn hẳn kênh public cùng tên,
-- cần tắt "Allow public access" trong Dashboard → Realtime → Settings
-- (CHỈ tắt sau khi mọi kênh broadcast/presence khác của web đã chuyển sang private,
-- ví dụ 'connect-planet-presence'; xem README mục "Realtime Authorization").

create or replace function public.realtime_topic_uuid(p_prefix text)
returns uuid
language plpgsql
stable
set search_path = public
as $$
declare
  v_topic text := realtime.topic();
begin
  if v_topic is null or left(v_topic, length(p_prefix)) <> p_prefix then
    return null;
  end if;
  begin
    return substr(v_topic, length(p_prefix) + 1)::uuid;
  exception when invalid_text_representation then
    return null;
  end;
end $$;

-- Người dùng có được vào kênh phòng thoại này không: chỉ khi đang giữ một chỗ còn hiệu lực
-- (heartbeat trong 2 phút) trong voice_room_members, được cấp bởi join_voice_room.
create or replace function public.can_use_voice_channel(p_room_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is not null
     and p_room_id is not null
     and exists (
       select 1 from public.voice_room_members m
        where m.room_id = p_room_id
          and m.user_id = auth.uid()
          and m.last_seen > now() - interval '2 minutes'
     );
$$;
revoke all on function public.can_use_voice_channel(uuid) from public, anon;
grant execute on function public.can_use_voice_channel(uuid) to authenticated;

-- Người dùng có được vào kênh tín hiệu cuộc gọi này không: là người gọi hoặc người nhận.
create or replace function public.can_use_call_channel(p_call_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is not null
     and p_call_id is not null
     and exists (
       select 1 from public.match_calls c
        where c.id = p_call_id
          and (c.caller_id = auth.uid() or c.callee_id = auth.uid())
          and c.status in ('ringing', 'accepted')
     );
$$;
revoke all on function public.can_use_call_channel(uuid) from public, anon;
grant execute on function public.can_use_call_channel(uuid) to authenticated;

do $$
begin
  if to_regclass('realtime.messages') is null then
    raise notice 'Bảng realtime.messages không tồn tại; bỏ qua chính sách Realtime Authorization.';
    return;
  end if;

  -- RLS trên realtime.messages do Supabase bật sẵn (bảng thuộc sở hữu của Supabase, không ALTER được).

  execute 'drop policy if exists "connect_voice_room_read" on realtime.messages';
  execute $p$
    create policy "connect_voice_room_read" on realtime.messages
      for select to authenticated
      using (
        realtime.messages.extension in ('broadcast', 'presence')
        and public.can_use_voice_channel(public.realtime_topic_uuid('voice-room-'))
      )
  $p$;

  execute 'drop policy if exists "connect_voice_room_write" on realtime.messages';
  execute $p$
    create policy "connect_voice_room_write" on realtime.messages
      for insert to authenticated
      with check (
        realtime.messages.extension in ('broadcast', 'presence')
        and public.can_use_voice_channel(public.realtime_topic_uuid('voice-room-'))
      )
  $p$;

  execute 'drop policy if exists "connect_match_call_read" on realtime.messages';
  execute $p$
    create policy "connect_match_call_read" on realtime.messages
      for select to authenticated
      using (
        realtime.messages.extension = 'broadcast'
        and public.can_use_call_channel(public.realtime_topic_uuid('match-call-'))
      )
  $p$;

  execute 'drop policy if exists "connect_match_call_write" on realtime.messages';
  execute $p$
    create policy "connect_match_call_write" on realtime.messages
      for insert to authenticated
      with check (
        realtime.messages.extension = 'broadcast'
        and public.can_use_call_channel(public.realtime_topic_uuid('match-call-'))
      )
  $p$;
end $$;

-- =====================================================================
-- 2. FORM LIÊN HỆ: giới hạn tần suất THEO EMAIL
-- =====================================================================
-- 001_schema.sql đã ràng buộc độ dài; 010_safety_hardening.sql đã có kiểm tra định dạng email
-- và chặn tràn toàn hệ thống (20 tin / 10 phút). Ở đây chỉ bổ sung: tối đa 3 tin / email / giờ.
create index if not exists contact_messages_email_idx on public.contact_messages (lower(email), created_at desc);

create or replace function public.contact_email_rate_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if (select count(*) from public.contact_messages
       where lower(email) = lower(new.email) and created_at > now() - interval '1 hour') >= 3 then
    raise exception 'Bạn đã gửi quá nhiều lời nhắn. Vui lòng thử lại sau.' using errcode = 'P0001';
  end if;
  return new;
end $$;

drop trigger if exists contact_email_rate_limit_trg on public.contact_messages;
create trigger contact_email_rate_limit_trg
  before insert on public.contact_messages
  for each row execute function public.contact_email_rate_limit();

-- =====================================================================
-- 3. BÁO CÁO TIN NHẮN RIÊNG
-- =====================================================================
-- Chỉ NGƯỜI NHẬN mới báo cáo được tin nhắn. Nội dung tin được chụp vào trường
-- `details` ngay lúc báo cáo để quản trị viên xem mà không cần quyền đọc DM.
alter table public.content_reports drop constraint if exists content_reports_content_type_check;
alter table public.content_reports
  add constraint content_reports_content_type_check
  check (content_type in
    ('moment','moment_comment','community_post','community_comment','profile','profile_post','direct_message'));

create or replace function public.prepare_dm_report()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_msg record;
  v_note text := new.details;
begin
  if new.content_type <> 'direct_message' then
    return new;
  end if;

  begin
    select id, sender_id, recipient_id, body into v_msg
      from public.direct_messages
     where id = new.content_id::uuid;
  exception when invalid_text_representation then
    raise exception 'Mã tin nhắn không hợp lệ.' using errcode = 'P0001';
  end;

  if v_msg.id is null or v_msg.recipient_id <> new.reporter_id then
    raise exception 'Bạn chỉ có thể báo cáo tin nhắn mà bạn đã nhận.' using errcode = 'P0001';
  end if;

  new.details := left(
    '[Tin nhắn riêng từ ' || v_msg.sender_id::text || '] ' || v_msg.body
    || case when v_note is not null then ' | Ghi chú: ' || v_note else '' end,
    500);
  return new;
end $$;

drop trigger if exists content_reports_prepare_dm on public.content_reports;
create trigger content_reports_prepare_dm
  before insert on public.content_reports
  for each row execute function public.prepare_dm_report();

-- =====================================================================
-- 4. XÓA TÀI KHOẢN: liệt kê tệp Storage của người dùng
-- =====================================================================
-- Tệp ở bucket 'moments' đặt tên ngẫu nhiên (ẩn danh) nên chỉ tìm được qua cột owner.
-- Hàm này CHỈ gọi được bằng service_role (Edge Function delete-account).
create or replace function public.account_storage_objects(p_user_id uuid)
returns table (bucket_id text, name text)
language sql
stable
security definer
set search_path = public, storage
as $$
  select o.bucket_id, o.name
    from storage.objects o
   where o.bucket_id in ('moments', 'profile-covers')
     and (o.owner = p_user_id or o.owner_id = p_user_id::text
          or (o.bucket_id = 'profile-covers' and (storage.foldername(o.name))[1] = p_user_id::text));
$$;
revoke all on function public.account_storage_objects(uuid) from public, anon, authenticated;
grant execute on function public.account_storage_objects(uuid) to service_role;
