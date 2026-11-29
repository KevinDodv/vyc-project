/** Luật hiển thị của màn tồn kho quế (TK 6.5): ô được chọn đi theo query `?hang=<id hạng>&luong=<luồng>`,
 *  số cân giữ nguyên chuỗi thập phân của API. */

import type { components } from "../../../api/v1";

/** Schema của xưởng; response của OWNER là lớp con (thêm tiền), màn này không hiện tiền. */
export type Stock = components["schemas"]["MaterialStockOut"];
export type StockRow = components["schemas"]["StockRowOut"];
export type StockCell = components["schemas"]["StockCellOut"];

export const STREAMS = ["CONTROLLED", "GENERAL"] as const;
export type Stream = (typeof STREAMS)[number];

export const STREAM_INFO: Record<Stream, { label: string; hint: string }> = {
  CONTROLLED: { label: "Vùng kiểm soát", hint: "làm được tinh dầu có QR" },
  GENERAL: { label: "Hàng chung", hint: "chỉ bán quế khô" },
};

export type Selection = { gradeId: number; stream: Stream };

export const LOT_LIST_ID = "danh-sach-lo";

function isStream(value: string | null): value is Stream {
  return STREAMS.some((stream) => stream === value);
}

/** Query sai hoặc thiếu → null (chỉ hiện bảng tồn). */
export function parseSelection(query: URLSearchParams): Selection | null {
  const grade = query.get("hang") ?? "";
  const stream = query.get("luong");
  if (!/^[1-9]\d{0,14}$/.test(grade) || !isStream(stream)) return null;
  return { gradeId: Number(grade), stream };
}

export function cellOf(row: StockRow, stream: Stream): StockCell {
  return stream === "CONTROLLED" ? row.controlled : row.general;
}

export function cellHref({ gradeId, stream }: Selection): string {
  return `?hang=${gradeId}&luong=${stream}#${LOT_LIST_ID}`;
}

/** Không dòng nào còn lô trong kho (kể cả khi bảng vẫn liệt kê các hạng đang dùng). */
export function isStockEmpty(stock: Stock): boolean {
  return stock.rows.every((row) => row.lot_count === 0);
}

export function lotListTitle(row: StockRow, stream: Stream): string {
  return `${row.material_name} ${row.grade_name} — ${STREAM_INFO[stream].label.toLowerCase()}`;
}
