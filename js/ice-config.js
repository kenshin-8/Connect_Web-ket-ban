/* Connect — cấu hình máy chủ ICE cho WebRTC (phòng thoại nhóm và gọi 1-1).

   Mặc định chỉ có STUN công cộng. Hai máy sau NAT đối xứng (một số mạng di động, văn phòng)
   cần máy chủ TURN để kết nối được. Cách bật TURN:

   1. Thuê/dựng TURN (Cloudflare Calls TURN, Twilio Network Traversal, Metered, hoặc coturn tự dựng).
   2. Điền thông tin vào TURN_SERVERS bên dưới.
      LƯU Ý: mọi thứ trong tệp này đều công khai với người truy cập. Hãy dùng thông tin đăng nhập
      TẠM THỜI (cấp theo phiên, hết hạn sau vài giờ) thay vì mật khẩu cố định, nếu nhà cung cấp hỗ trợ.
*/
const STUN_SERVERS = [{ urls: "stun:stun.l.google.com:19302" }];

// Ví dụ:
// const TURN_SERVERS = [{ urls: ["turn:turn.example.com:3478?transport=udp", "turns:turn.example.com:5349?transport=tcp"], username: "USER", credential: "PASSWORD" }];
const TURN_SERVERS = [];

export const ICE_SERVERS = [...STUN_SERVERS, ...TURN_SERVERS];
