/** Dựng thân POST, PATCH /receipts, điều kiện được lưu và quyền sửa phiếu (TK 9, BR-05). */

import { ApiRequestError } from "../../../../scripts/admin/api";
import { parseApiError } from "../../form";
import type { DraftLine, ReceiptOut, Role } from "./types";

export const MAX_NOTE = 1000;
export const MAX_REASON = 500;

export type LineBody = {
  id?: number;
  material_id: number;
  grade_id: number;
  weight_kg: string;
  unit_price: number;
};

/** Luôn gửi đơn giá đang hiện trên màn, để phiếu lưu đúng số tiền người lập đã đọc cho người bán. */
export function lineBodies(lines: readonly DraftLine[]): LineBody[] {
  return lines.map((line) => ({
    ...(line.id === null ? {} : { id: line.id }),
    material_id: line.materialId,
    grade_id: line.gradeId,
    weight_kg: line.weightKg,
    unit_price: line.unitPrice,
  }));
}

export function createBody(input: {
  supplierId: number;
  /** Chỉ gửi khi người bán có từ 2 đồi; 1 đồi thì máy chủ tự gắn. */
  plotId: number | null;
  note: string;
  lines: readonly DraftLine[];
}) {
  return {
    supplier_id: input.supplierId,
    ...(input.plotId === null ? {} : { plot_id: input.plotId }),
    note: input.note.trim() || null,
    lines: lineBodies(input.lines),
  };
}

export function patchBody(input: {
  plotId: number | null;
  currentPlotId: number | null;
  note: string;
  reason: string;
  lines: readonly DraftLine[];
}) {
  const changedPlot = input.plotId !== null && input.plotId !== input.currentPlotId;
  const reason = input.reason.trim();
  return {
    ...(changedPlot ? { plot_id: input.plotId } : {}),
    note: input.note.trim() || null,
    ...(reason ? { reason } : {}),
    lines: lineBodies(input.lines),
  };
}

export type PlotState =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "failed" }
  | { kind: "ready"; count: number; selected: number | null };

/** Còn thiếu gì thì nút «Lưu và in» tắt và hiện câu này. null: bấm lưu được. */
export function missingForSave(input: {
  hasSupplier: boolean;
  plot: PlotState;
  /** Phải có đồi khi người bán có từ 2 đồi: lúc lập phiếu, hoặc lúc sửa mà có thêm dòng mới. */
  plotRequired: boolean;
  lineCount: number;
}): string | null {
  if (!input.hasSupplier) return "Chọn người bán";
  if (input.plot.kind === "loading") return "Đang tải đồi quế";
  if (input.plot.kind === "failed") return "Chưa tải được đồi quế";
  const { plot } = input;
  if (input.plotRequired && plot.kind === "ready" && plot.count >= 2 && plot.selected === null) {
    return "Chọn đồi quế";
  }
  if (input.lineCount === 0) return "Thêm ít nhất một dòng hàng";
  return null;
}

/** Kiểm lúc bấm lưu: không để mất dòng đang gõ dở, phiếu ngày trước phải có lý do. */
export function blockOnSave(input: {
  editingLine: number | null;
  pendingWeight: string;
  needsReason: boolean;
  reason: string;
}): string | null {
  if (input.editingLine !== null) {
    return `Đang sửa dòng ${input.editingLine}: bấm «Cập nhật dòng» hoặc «Bỏ qua» trước khi lưu`;
  }
  if (input.pendingWeight.trim()) {
    return `Số cân ${input.pendingWeight.trim()} chưa thêm vào phiếu: bấm Enter để thêm, hoặc xoá ô số cân`;
  }
  if (input.needsReason && !input.reason.trim()) {
    return "Phiếu đã qua ngày lập, hãy ghi lý do sửa";
  }
  return null;
}

export const CHECK_BEFORE_RETRY =
  "Chưa chắc phiếu đã lưu: bấm «Phiếu hôm nay» kiểm tra trước khi lưu lại.";

/** Câu lỗi hiện trên màn: nguyên văn `message` của máy chủ. Lỗi mạng hoặc 5xx khi lập phiếu mới
 *  thì nhắc kiểm tra, vì máy chủ có thể đã lưu. */
export function saveErrorMessage(error: unknown, creating: boolean): string {
  const parsed = parseApiError(error);
  const text = [parsed.general, ...Object.values(parsed.fields)].filter(Boolean).join(". ");
  const unknownOutcome = !(error instanceof ApiRequestError) || error.status >= 500;
  return creating && unknownOutcome ? `${text}. ${CHECK_BEFORE_RETRY}` : text;
}

export function printPath(receiptId: number): string {
  return `/quan-ly/phieu-nhap/${receiptId}/in`;
}

/** «2026-11-20» theo giờ Việt Nam. */
export function vnDate(value: string | Date): string {
  const date = typeof value === "string" ? new Date(value) : value;
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" }).format(date);
}

export type EditPermission = { ok: true; needsReason: boolean } | { ok: false; message: string };

/** BR-05, chỉ để báo sớm: máy chủ kiểm lại khi PATCH. */
export function editPermission(
  receipt: Pick<ReceiptOut, "code" | "status" | "created_at" | "created_by_id" | "lines">,
  user: { id: number; role: Role },
  now: Date = new Date(),
): EditPermission {
  const sameDay = vnDate(receipt.created_at) === vnDate(now);
  if (user.role !== "OWNER") {
    if (!sameDay) return { ok: false, message: "Chỉ chủ doanh nghiệp được sửa phiếu ngày trước" };
    if (receipt.created_by_id !== user.id) {
      return { ok: false, message: "Bạn chỉ sửa, huỷ được phiếu do mình lập" };
    }
  }
  if (receipt.status !== "SAVED") {
    return { ok: false, message: `Phiếu ${receipt.code} đã huỷ, không sửa được` };
  }
  const gone = receipt.lines.find((l) => l.status !== "CANCELLED" && l.status !== "IN_STOCK");
  if (gone) {
    return {
      ok: false,
      message: `Lô ${gone.code} không còn trong kho, không sửa được phiếu ${receipt.code}`,
    };
  }
  return { ok: true, needsReason: !sameDay };
}
