/** Bố cục tem lô (TK 6.2). Tem vẽ bằng SVG trong hệ toạ độ 40 × 30 rồi phóng theo khổ tem trong cài đặt:
 *  CSP của app quản lý chặn style nội tuyến, còn thuộc tính width/height tính bằng mm thì không bị chặn. */
import { QR_BORDER } from "./qr";

export type LabelSize = { width_mm: number; height_mm: number };

export const DEFAULT_LABEL_SIZE: LabelSize = { width_mm: 40, height_mm: 30 };

/** Dữ liệu một tem, khớp `labels[]` của `GET /receipts/{id}/print`. Không có giá. */
export type LotLabelData = {
  code: string;
  material_name: string;
  grade_name: string;
  weight_kg: string;
  receipt_date: string;
  supplier_name: string;
  stream: string;
};

export const MIN_QR_MM = 18;
/** Cạnh khung QR (gồm viền trắng) trên hệ 40 × 30. */
export const QR_BOX = 21.6;

export function labelScale({ width_mm, height_mm }: LabelSize): number {
  return Math.min(width_mm / DEFAULT_LABEL_SIZE.width_mm, height_mm / DEFAULT_LABEL_SIZE.height_mm);
}

/** Cạnh mã QR in ra (mm, không tính viền trắng); `modules` là `qrPath(code).size`. */
export function printedQrMm(size: LabelSize, modules: number): number {
  return (QR_BOX * labelScale(size) * (modules - 2 * QR_BORDER)) / modules;
}

/** Ngắt chữ cho SVG (không tự xuống dòng): tối đa `maxLines` dòng, mỗi dòng `maxChars` ký tự,
 *  thừa thì kết thúc bằng «…». */
export function wrapText(text: string, maxChars: number, maxLines: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (let word of text.trim().split(/\s+/).filter(Boolean)) {
    if (line && line.length + 1 + word.length <= maxChars) {
      line += ` ${word}`;
      continue;
    }
    if (line) lines.push(line);
    while (word.length > maxChars) {
      lines.push(word.slice(0, maxChars));
      word = word.slice(maxChars);
    }
    line = word;
  }
  if (line) lines.push(line);
  if (lines.length <= maxLines) return lines;
  const kept = lines.slice(0, maxLines);
  const last = kept[maxLines - 1] ?? "";
  kept[maxLines - 1] = `${last.slice(0, maxChars - 1).trimEnd()}…`;
  return kept;
}
