/** Logic dòng hàng, tổng phiếu và cảnh báo giá (TK 6.2, BR-04). TypeScript thuần, không đụng DOM.
 *  Số cân tính bằng số nguyên «phần trăm kg» (BigInt) để khớp Decimal của backend. */

import { formatPrice, parsePrice } from "../../catalog-ph1a/prices";
import { formatKg, formatVnd } from "../shared/format";
import { parseWeight } from "../shared/weight";
import type { BoardCell, DraftLine, MaterialOut } from "./types";

/** Giới hạn số dòng của một phiếu (backend `MAX_LINES`). */
export const MAX_LINES = 100;

/** «120.50» → 12050. Chỉ nhận chuỗi tối đa 2 số lẻ (đầu ra của `parseWeight` hoặc API). */
export function weightCents(weightKg: string): bigint {
  const [integer = "0", fraction = ""] = weightKg.split(".");
  return BigInt(integer) * 100n + BigInt(fraction.padEnd(2, "0").slice(0, 2));
}

function centsToKg(cents: bigint): string {
  const digits = cents.toString().padStart(3, "0");
  return `${digits.slice(0, -2)}.${digits.slice(-2)}`;
}

/** BR-04: amount = round(weight_kg × unit_price), nửa đồng làm tròn lên. */
export function lineAmount(weightKg: string, unitPrice: number): number {
  return Number((weightCents(weightKg) * BigInt(unitPrice) + 50n) / 100n);
}

export function totals(lines: readonly DraftLine[]): { kg: string; amount: number } {
  let cents = 0n;
  let amount = 0;
  for (const line of lines) {
    cents += weightCents(line.weightKg);
    amount += lineAmount(line.weightKg, line.unitPrice);
  }
  return { kg: centsToKg(cents), amount };
}

export function boardPrice(board: readonly BoardCell[], gradeId: number): number | null {
  return board.find((cell) => cell.gradeId === gradeId)?.price ?? null;
}

/** Lệch QUÁ `pct` % so với bảng giá (đúng bằng thì không cảnh báo). Không có giá bảng thì thôi. */
export function priceDeviates(unitPrice: number, reference: number | null, pct: number): boolean {
  return reference !== null && Math.abs(unitPrice - reference) * 100 > pct * reference;
}

export type Warning = { key: number; text: string };

/** Cảnh báo vàng, không chặn lưu. Số dòng theo thứ tự đang hiện trên màn. */
export function deviationWarnings(
  lines: readonly DraftLine[],
  board: readonly BoardCell[],
  pct: number,
): Warning[] {
  return lines.flatMap((line, index) => {
    const reference = boardPrice(board, line.gradeId);
    if (reference === null || !priceDeviates(line.unitPrice, reference, pct)) return [];
    const text =
      `Dòng ${index + 1} (${line.materialName} ${line.gradeName}): giá ` +
      `${formatVnd(line.unitPrice)}/kg lệch hơn ${pct}% so với bảng giá ` +
      `(${formatVnd(reference)}/kg). Vẫn lưu được.`;
    return [{ key: line.key, text }];
  });
}

/** «2026-11-19» → «19/11». */
export function shortDate(iso: string): string {
  const match = /^\d{4}-(\d{2})-(\d{2})$/.exec(iso);
  return match ? `${match[2]}/${match[1]}` : iso;
}

/** Banner khi giá đang dùng không phải giá của ngày phiếu. null: không cần banner.
 *  `today` false: phiếu đang sửa thuộc ngày khác, câu chữ nói theo ngày phiếu. */
export function staleBanner(
  board: readonly BoardCell[],
  priceDate: string,
  today = true,
): string | null {
  const priced = board.filter((cell) => cell.price !== null && cell.effectiveDate !== null);
  const stale = priced
    .map((cell) => cell.effectiveDate ?? "")
    .filter((date) => date < priceDate)
    .sort();
  const latest = stale.at(-1);
  if (!latest) return null;
  const day = today ? "hôm nay" : `ngày ${shortDate(priceDate)}`;
  if (stale.length === priced.length) {
    return `Chưa có giá ${day}, đang dùng giá ngày ${shortDate(latest)}`;
  }
  return `Một số hạng chưa có giá ${day}, đang dùng giá cũ (gần nhất ngày ${shortDate(latest)})`;
}

/** Chữ dưới nút hạng: «45.000 đ/kg», giá cũ thì kèm ngày. */
export function gradePriceLabel(
  board: readonly BoardCell[],
  gradeId: number,
  priceDate: string,
): string {
  const cell = board.find((c) => c.gradeId === gradeId);
  if (!cell || cell.price === null) return "Chưa có giá";
  const text = `${formatVnd(cell.price)}/kg`;
  return cell.effectiveDate && cell.effectiveDate < priceDate
    ? `${text} (${shortDate(cell.effectiveDate)})`
    : text;
}

// ----------------------------------------------------------------------------- ô nhập một dòng

/** Trạng thái vùng «Thêm dòng hàng». */
export type Editor = {
  materialId: number | null;
  gradeId: number | null;
  weight: string;
  price: string;
  /** Người dùng bấm «Sửa giá», hoặc dòng đang sửa có giá khác bảng. */
  priceOpen: boolean;
  /** Dòng đang sửa; null là đang thêm dòng mới. */
  editingKey: number | null;
};

export function emptyEditor(
  materialId: number | null = null,
  gradeId: number | null = null,
): Editor {
  return { materialId, gradeId, weight: "", price: "", priceOpen: false, editingKey: null };
}

/** Ô đơn giá hiện khi đang sửa giá, hoặc hạng đã chọn chưa từng có giá (bắt buộc gõ tay). */
export function needsPriceBox(editor: Editor, board: readonly BoardCell[]): boolean {
  return (
    editor.gradeId !== null && (editor.priceOpen || boardPrice(board, editor.gradeId) === null)
  );
}

/** Đổi nguyên liệu: bỏ hạng và giá đang gõ, giữ số cân. */
export function chooseMaterial(editor: Editor, materialId: number): Editor {
  if (editor.materialId === materialId) return editor;
  return { ...editor, materialId, gradeId: null, price: "", priceOpen: false };
}

/** Đổi hạng thì giá quay về giá bảng của hạng mới (như backend khi đổi hạng). */
export function chooseGrade(editor: Editor, gradeId: number): Editor {
  if (editor.gradeId === gradeId) return editor;
  return { ...editor, gradeId, price: "", priceOpen: false };
}

/** Đưa một dòng lên vùng nhập để sửa. `withPrice`: bấm «Sửa giá». */
export function editLine(line: DraftLine, board: readonly BoardCell[], withPrice = false): Editor {
  const priceOpen = withPrice || boardPrice(board, line.gradeId) !== line.unitPrice;
  return {
    materialId: line.materialId,
    gradeId: line.gradeId,
    weight: formatKg(line.weightKg).replaceAll(".", ""),
    price: priceOpen ? formatPrice(line.unitPrice) : "",
    priceOpen,
    editingKey: line.key,
  };
}

export type EditorField = "material" | "grade" | "weight" | "price";
export type ResolvedLine =
  | { ok: true; line: Omit<DraftLine, "key" | "id"> }
  | { ok: false; field: EditorField; message: string };

/** Kiểm vùng nhập và dựng dòng. Đơn giá: ô đơn giá nếu đang mở và có chữ, không thì giá bảng. */
export function resolveEditor(
  editor: Editor,
  materials: readonly MaterialOut[],
  board: readonly BoardCell[],
): ResolvedLine {
  const material = materials.find((m) => m.id === editor.materialId);
  if (!material) return { ok: false, field: "material", message: "Chọn nguyên liệu trước" };
  const grade = material.grades.find((g) => g.id === editor.gradeId);
  if (!grade) return { ok: false, field: "grade", message: "Chọn hạng trước" };
  if (!editor.weight.trim()) return { ok: false, field: "weight", message: "Gõ số cân" };
  const weightKg = parseWeight(editor.weight);
  if (weightKg === null) {
    return {
      ok: false,
      field: "weight",
      message: "Số cân không hợp lệ: số lớn hơn 0, tối đa 2 số lẻ, ví dụ 120,5 (từ 1000 gõ liền)",
    };
  }
  let unitPrice = boardPrice(board, grade.id);
  if (needsPriceBox(editor, board)) {
    const parsed = parsePrice(editor.price);
    if (!parsed.ok) return { ok: false, field: "price", message: parsed.message };
    unitPrice = parsed.value ?? unitPrice;
  }
  if (unitPrice === null) {
    return { ok: false, field: "price", message: "Hạng này chưa có giá, hãy gõ đơn giá" };
  }
  return {
    ok: true,
    line: {
      materialId: material.id,
      materialName: material.name,
      gradeId: grade.id,
      gradeName: grade.name,
      weightKg,
      unitPrice,
    },
  };
}

export type CommitResult =
  | { ok: true; lines: DraftLine[]; editor: Editor }
  | { ok: false; field: EditorField; message: string };

/** Enter hoặc «Thêm dòng» / «Cập nhật dòng». Sau đó giữ nguyên liệu và hạng đang chọn, xoá số cân. */
export function commitEditor(
  lines: readonly DraftLine[],
  editor: Editor,
  materials: readonly MaterialOut[],
  board: readonly BoardCell[],
): CommitResult {
  const resolved = resolveEditor(editor, materials, board);
  if (!resolved.ok) return resolved;
  let next: DraftLine[];
  if (editor.editingKey === null) {
    if (lines.length >= MAX_LINES) {
      return {
        ok: false,
        field: "weight",
        message: `Một phiếu tối đa ${MAX_LINES} dòng, hãy lưu rồi lập phiếu mới`,
      };
    }
    const key = lines.reduce((max, line) => Math.max(max, line.key), 0) + 1;
    next = [...lines, { key, id: null, ...resolved.line }];
  } else {
    next = lines.map((line) =>
      line.key === editor.editingKey ? { ...line, ...resolved.line } : line,
    );
  }
  return { ok: true, lines: next, editor: emptyEditor(editor.materialId, editor.gradeId) };
}
