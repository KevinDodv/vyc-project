/** Mã đọc từ máy quét QR chế độ bàn phím (TK mục 11): bỏ ký tự điều khiển và khoảng trắng hai đầu,
 *  chuyển chữ hoa. Chuỗi rỗng nghĩa là không có mã. Không tự đoán mã đúng hay sai: để API trả lời. */
export function normalizeScanCode(raw: string): string {
  return raw
    .replace(/\p{Cc}/gu, "")
    .trim()
    .toUpperCase();
}
