// Connect — Edge Function: xóa tài khoản người dùng đang đăng nhập.
//
// Triển khai:   supabase functions deploy delete-account
// Biến môi trường (Supabase tự cấp SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY).
// Tùy chọn: ALLOWED_ORIGINS="https://ten-mien-cua-ban.com,http://127.0.0.1:5501" (mặc định chỉ cho cùng nguồn gốc cấu hình).
//
// Quy trình an toàn:
//   1. Xác thực JWT của người gọi (không tin dữ liệu từ client).
//   2. Bắt buộc nhập lại mật khẩu và gõ đúng từ khóa xác nhận.
//   3. Từ chối nếu tài khoản là quản trị viên (phải thu hồi quyền trước).
//   4. Xóa tệp Storage (ảnh bìa, ảnh/video/ghi âm đã đăng).
//   5. Xóa người dùng Auth; các bảng khác tự xóa theo khóa ngoại ON DELETE CASCADE.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ALLOWED = (Deno.env.get("ALLOWED_ORIGINS") || "").split(",").map((s) => s.trim()).filter(Boolean);
const CONFIRM_WORD = "XOA TAI KHOAN";

function cors(req: Request) {
  const origin = req.headers.get("origin") || "";
  const allow = ALLOWED.length === 0 ? origin : ALLOWED.includes(origin) ? origin : ALLOWED[0];
  return {
    "Access-Control-Allow-Origin": allow,
    "Access-Control-Allow-Headers": "authorization, content-type, apikey, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}
const json = (req: Request, status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors(req), "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors(req) });
  if (req.method !== "POST") return json(req, 405, { error: "Phương thức không được hỗ trợ." });

  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token) return json(req, 401, { error: "Bạn cần đăng nhập." });

  const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: userData, error: userError } = await admin.auth.getUser(token);
  const user = userData?.user;
  if (userError || !user || !user.email) return json(req, 401, { error: "Phiên đăng nhập không hợp lệ." });

  let body: { password?: string; confirm?: string } = {};
  try { body = await req.json(); } catch { /* để trống */ }
  if ((body.confirm || "").trim().toUpperCase() !== CONFIRM_WORD) {
    return json(req, 400, { error: `Hãy gõ đúng cụm "${CONFIRM_WORD}" để xác nhận.` });
  }
  if (!body.password) return json(req, 400, { error: "Hãy nhập lại mật khẩu để xác nhận." });

  // Xác thực lại bằng mật khẩu, dùng client riêng để không đổi phiên của service client.
  const verifier = createClient(SUPABASE_URL, ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error: pwError } = await verifier.auth.signInWithPassword({ email: user.email, password: body.password });
  if (pwError) return json(req, 403, { error: "Mật khẩu không đúng." });

  // Không cho quản trị viên tự xóa (tránh mất owner của hệ thống).
  const { data: adminRow } = await admin.from("admins").select("user_id").eq("user_id", user.id).maybeSingle();
  if (adminRow) {
    return json(req, 409, { error: "Tài khoản quản trị không thể tự xóa. Hãy nhờ owner gỡ quyền quản trị trước." });
  }

  // Xóa tệp Storage. Lỗi ở bước này không chặn việc xóa tài khoản, nhưng được báo lại.
  let storageWarning = false;
  try {
    const { data: objects, error } = await admin.rpc("account_storage_objects", { p_user_id: user.id });
    if (error) throw error;
    const byBucket = new Map<string, string[]>();
    for (const o of (objects || []) as { bucket_id: string; name: string }[]) {
      byBucket.set(o.bucket_id, [...(byBucket.get(o.bucket_id) || []), o.name]);
    }
    for (const [bucket, names] of byBucket) {
      for (let i = 0; i < names.length; i += 100) {
        const { error: rmError } = await admin.storage.from(bucket).remove(names.slice(i, i + 100));
        if (rmError) storageWarning = true;
      }
    }
  } catch (e) {
    console.error("delete-account storage cleanup:", e);
    storageWarning = true;
  }

  const { error: delError } = await admin.auth.admin.deleteUser(user.id);
  if (delError) {
    console.error("delete-account deleteUser:", delError);
    return json(req, 500, { error: "Chưa xóa được tài khoản. Vui lòng thử lại hoặc liên hệ quản trị viên." });
  }
  return json(req, 200, { ok: true, storageWarning });
});
