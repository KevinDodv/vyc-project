/** Luật của màn kiểm kê lô quế (TK 6.5, AC-07): danh sách mã đã quét và cách trình bày kết quả của
 *  `POST /stocktakes`. Không đụng DOM. Việc so thiếu, thừa là của API, ở đây không tính lại. */

import type { components } from "../../../api/v1";
import { formatKg } from "../shared/format";
import { normalizeScanCode } from "../shared/scan";

export type StocktakeResponse = components["schemas"]["StocktakeOut"];
type Reason = components["schemas"]["UnexpectedOut"]["reason"];

/** Giới hạn của `StocktakeIn`: vượt thì cả lần gửi bị API từ chối, nên chặn ngay lúc quét. */
export const MAX_CODES = 5000;
export const MAX_CODE_LENGTH = 100;

export type ScanOutcome =
  | { kind: "added"; code: string; codes: string[] }
  | { kind: "rejected"; message: string }
  | { kind: "empty" };

/** Thêm một mã quét hoặc gõ vào cuối danh sách. Không đoán mã đúng hay sai: mã lạ vẫn vào danh sách
 *  để API báo «thừa / lạ». */
export function addScan(codes: readonly string[], raw: string): ScanOutcome {
  const code = normalizeScanCode(raw);
  if (!code) return { kind: "empty" };
  if (code.length > MAX_CODE_LENGTH) {
    return { kind: "rejected", message: "Mã quá dài, không phải tem lô. Quét lại tem NL-…" };
  }
  if (codes.includes(code)) {
    return { kind: "rejected", message: `Mã ${code} đã quét rồi, không thêm nữa` };
  }
  if (codes.length >= MAX_CODES) {
    return {
      kind: "rejected",
      message: `Đã đủ ${MAX_CODES} mã cho một lần kiểm, không thêm được mã ${code}`,
    };
  }
  return { kind: "added", code, codes: [...codes, code] };
}

const REASON_LABEL: Record<Reason, string> = {
  NOT_FOUND: "Không có trong hệ thống",
  RESERVED: "Đang giữ cho lệnh sản xuất",
  USED: "Đã dùng cho sản xuất",
  SOLD: "Đã bán",
  CANCELLED: "Đã huỷ",
};

export type Tone = "missing" | "unexpected";

export type ResultView = {
  /** Câu báo «Khớp» khi không thiếu, không thừa; ngược lại null. */
  matchedMessage: string | null;
  /** Chỉ nhóm có mã, «Thiếu» đứng trước. */
  groups: { tone: Tone; title: string; items: string[] }[];
  stats: { label: string; value: number; tone: Tone | null }[];
};

export function resultView({ matched, missing, unexpected }: StocktakeResponse): ResultView {
  const inStock = matched.length + missing.length;
  const groups: ResultView["groups"] = [];
  if (missing.length > 0) {
    groups.push({
      tone: "missing",
      title: `Thiếu ${missing.length} lô`,
      items: missing.map(
        (lot) => `${lot.code} (${lot.material} ${lot.grade}, ${formatKg(lot.weight_kg)} kg)`,
      ),
    });
  }
  if (unexpected.length > 0) {
    groups.push({
      tone: "unexpected",
      title: `Thừa / lạ ${unexpected.length} mã`,
      items: unexpected.map(
        // Máy chủ có thể thêm lý do mới trước khi giao diện biết.
        ({ code, reason }) => `${code}: ${REASON_LABEL[reason] ?? "Không còn trong kho"}`,
      ),
    });
  }
  return {
    matchedMessage: groups.length === 0 ? `Khớp: đủ ${inStock} lô trong kho` : null,
    groups,
    stats: [
      { label: "lô trong kho theo hệ thống", value: inStock, tone: null },
      { label: "khớp", value: matched.length, tone: null },
      { label: "thiếu", value: missing.length, tone: missing.length ? "missing" : null },
      {
        label: "thừa / lạ",
        value: unexpected.length,
        tone: unexpected.length ? "unexpected" : null,
      },
    ],
  };
}
