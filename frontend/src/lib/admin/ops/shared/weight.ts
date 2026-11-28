/** Đọc số cân người dùng gõ (mockup A-09): dấu phẩy hoặc dấu chấm đứng một mình LUÔN là dấu thập phân,
 *  số từ 1000 gõ liền («1180»). Vì vậy «1.180» là 1,18 kg, không phải 1180 kg: màn nhập nên hiện lại
 *  số đã đọc bằng `formatKg` để người gõ thấy ngay. Không dùng parseFloat. */

/** `weight_kg` ở API: tối đa 10 chữ số, trong đó 2 số lẻ. */
const MAX_INTEGER_DIGITS = 8;

/** Trả chuỗi đúng 2 số lẻ để gửi API («120.50»). `null` khi không đọc được, bằng 0, quá lớn,
 *  hoặc có số lẻ thứ ba trở đi khác 0 (không tự làm tròn số cân). */
export function parseWeight(raw: string): string | null {
  const match = /^(\d+)(?:[.,](\d+))?$/.exec(raw.trim());
  if (!match) return null;
  const integer = (match[1] ?? "").replace(/^0+(?=\d)/, "");
  const fraction = match[2] ?? "";
  if (integer.length > MAX_INTEGER_DIGITS || /[^0]/.test(fraction.slice(2))) return null;
  const decimals = fraction.slice(0, 2).padEnd(2, "0");
  if (integer === "0" && decimals === "00") return null;
  return `${integer}.${decimals}`;
}
