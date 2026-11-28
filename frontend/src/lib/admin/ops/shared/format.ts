/** Định dạng hiển thị của các màn kho và phiếu: «1.180,5», «5.422.500 đ», «20/11/2026». */

const EMPTY = "—";

/** Chấm phân cách hàng nghìn cho chuỗi chữ số. */
function groupDigits(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+$)/g, ".");
}

/** Số cân từ API là chuỗi thập phân («1180.50») → «1.180,5». Không kèm đơn vị. Xử lý trên chuỗi,
 *  không parseFloat. Nhận cả number (làm tròn 2 số lẻ). Giá trị không hợp lệ → «—».
 *  Không dùng cho chữ người dùng đang gõ: đọc bằng `parseWeight` trước. */
export function formatKg(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return EMPTY;
  const text = typeof value === "number" ? value.toFixed(2) : value.trim();
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(text);
  if (!match) return EMPTY;
  const sign = match[1] ?? "";
  const integer = groupDigits((match[2] ?? "").replace(/^0+(?=\d)/, ""));
  const fraction = (match[3] ?? "").replace(/0+$/, "");
  return fraction ? `${sign}${integer},${fraction}` : `${sign}${integer}`;
}

/** Tiền là số nguyên VND: 5422500 → «5.422.500 đ». Không có giá trị (WORKSHOP không được xem) → «—». */
export function formatVnd(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || !Number.isSafeInteger(amount)) return EMPTY;
  const sign = amount < 0 ? "-" : "";
  return `${sign}${groupDigits(String(Math.abs(amount)))} đ`;
}

/** Ngày từ API («2026-11-20») → «20/11/2026». Chuỗi khác kiểu thì giữ nguyên. */
export function formatDate(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : isoDate;
}
