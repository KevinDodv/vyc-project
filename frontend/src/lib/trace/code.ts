// Chuẩn hoá mã khách quét hoặc gõ tay (BR-16, frontend-seo.md 6.6).

/** Mã của dữ liệu mẫu. Chứa "-" và "O" nên phải đứng ngoài phép chuẩn hoá serial;
 *  serial thật không bao giờ có "O" nên không đụng nhau. */
const DEMO_CODE = /^DEMO-[A-Z0-9]{1,20}$/;

/** 10 ký tự Crockford Base32: bỏ I, L, O, U. */
const SERIAL = /^[0-9A-HJKMNP-TV-Z]{10}$/;

/** Đặt an toàn vào đường dẫn /q/<mã>: không "/", "\", ".", ký tự điều khiển. */
const URL_SAFE = /^[A-Z0-9-]{1,40}$/;

/** Chữ hoa, bỏ "-" và khoảng trắng, O→0, I/L→1. Trả null nếu không đúng 10 ký tự Crockford. */
export function normalizeSerial(raw: string): string | null {
  const code = raw
    .toUpperCase()
    .replace(/[\s-]+/g, "")
    .replaceAll("O", "0")
    .replace(/[IL]/g, "1");
  return SERIAL.test(code) ? code : null;
}

/** Mã hợp lệ ở dạng chuẩn (serial hoặc mã mẫu), null nếu sai định dạng. */
export function normalizeCode(raw: string): string | null {
  const upper = raw.trim().toUpperCase();
  return DEMO_CODE.test(upper) ? upper : normalizeSerial(upper);
}

/** Đích /q/<mã> cho ô nhập tay. Mã sai định dạng vẫn sang /q/ để khách thấy «Mã không có trong
 *  hệ thống»; trả null khi chuỗi không đặt được vào đường dẫn. */
export function lookupCode(raw: string): string | null {
  const code = normalizeCode(raw);
  if (code) return code;
  const upper = raw.trim().toUpperCase();
  return URL_SAFE.test(upper) ? upper : null;
}
