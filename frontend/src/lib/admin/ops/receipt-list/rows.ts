/** Một phiếu từ API thành một dòng của danh sách, kèm việc được làm theo BR-05. */

import { editPermission, printPath } from "../receipt-form/save";
import { formatDate, formatKg, formatVnd } from "../shared/format";
import type { ReceiptOut, ReceiptOwnerOut, User } from "./types";

export type ReceiptActions = {
  /** null: phiếu đã hủy, không in (tránh dán tem cho lô không còn). */
  printHref: string | null;
  /** null: không được sửa, hủy. */
  change: { editHref: string; needsReason: boolean } | null;
  /** Câu chữ xám thay cho hai nút khi người xem không có quyền. */
  blocked: string | null;
};

export type ReceiptRow = {
  id: number;
  code: string;
  date: string;
  supplierName: string;
  totalKg: string;
  /** Chỉ có nghĩa với OWNER; trang của WORKSHOP không dựng cột này. */
  totalAmount: string;
  createdBy: string;
  cancelled: boolean;
  cancelReason: string | null;
  /** «có lô đã bán», «có lô đã dùng»: phiếu không còn sửa, hủy được. */
  lotNote: string | null;
  actions: ReceiptActions;
};

function lotNote(receipt: ReceiptOut): string | null {
  const gone = receipt.lines
    .map((lot) => lot.status)
    .filter((status) => status !== "CANCELLED" && status !== "IN_STOCK");
  if (gone.length === 0) return null;
  return gone.every((status) => status === "SOLD") ? "có lô đã bán" : "có lô đã dùng";
}

/** Chỉ để ẩn hiện nút: máy chủ kiểm lại quyền khi sửa, hủy. */
export function receiptActions(
  receipt: ReceiptOut,
  user: User,
  now: Date = new Date(),
): ReceiptActions {
  if (receipt.status !== "SAVED") return { printHref: null, change: null, blocked: null };
  const printHref = printPath(receipt.id);
  const permission = editPermission(receipt, user, now);
  if (permission.ok) {
    const editHref = `/quan-ly/nhap-hang/${receipt.id}/sua`;
    return {
      printHref,
      change: { editHref, needsReason: permission.needsReason },
      blocked: null,
    };
  }
  // OWNER chỉ bị chặn vì lô đã rời kho: cột trạng thái đã ghi, không lặp lại.
  const blocked = user.role === "OWNER" ? null : permission.message;
  return { printHref, change: null, blocked };
}

export function toRow(
  receipt: ReceiptOut | ReceiptOwnerOut,
  user: User,
  now: Date = new Date(),
): ReceiptRow {
  const cancelled = receipt.status === "CANCELLED";
  return {
    id: receipt.id,
    code: receipt.code,
    date: formatDate(receipt.receipt_date),
    supplierName: receipt.supplier_name,
    totalKg: formatKg(receipt.total_kg),
    totalAmount: formatVnd("total_amount" in receipt ? receipt.total_amount : null),
    createdBy: receipt.created_by_name,
    cancelled,
    cancelReason: cancelled ? receipt.cancel_reason : null,
    lotNote: cancelled ? null : lotNote(receipt),
    actions: receiptActions(receipt, user, now),
  };
}
