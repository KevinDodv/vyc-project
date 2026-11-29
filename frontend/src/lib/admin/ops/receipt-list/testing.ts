/** Dữ liệu mẫu cho test của danh sách và trang in phiếu nhập. */

import type { ReceiptOut, ReceiptOwnerOut } from "./types";

export const NOW = new Date("2026-11-20T03:00:00Z");
export const TODAY = "2026-11-20";
export const WORKSHOP = { id: 2, role: "WORKSHOP" as const };
export const OWNER = { id: 1, role: "OWNER" as const };

type Line = ReceiptOut["lines"][number];

export function lot(over: Partial<Line> = {}): Line {
  return {
    id: 11,
    code: "NL-2611-0007",
    line_no: 1,
    material_id: 1,
    material_name: "Vỏ quế",
    grade_id: 1,
    grade_name: "Loại 1",
    weight_kg: "120.50",
    plot_id: 3,
    stream: "CONTROLLED",
    status: "IN_STOCK",
    ...over,
  };
}

/** Phiếu như WORKSHOP nhận khi không được xem giá. */
export function receipt(over: Partial<ReceiptOut> = {}): ReceiptOut {
  return {
    id: 5,
    code: "PN-261120-005",
    receipt_date: TODAY,
    supplier_id: 7,
    supplier_code: "NB-0007",
    supplier_name: "Gia đình (đồi nhà)",
    supplier_area_name: "Thôn Một, Xã Đại Sơn",
    plot_id: 3,
    plot_code: "DQ-0003",
    total_kg: "120.50",
    note: null,
    status: "SAVED",
    cancel_reason: null,
    created_by_id: WORKSHOP.id,
    created_by_name: "Thủ kho (mẫu)",
    created_at: "2026-11-20T01:00:00Z",
    updated_at: "2026-11-20T01:00:00Z",
    lines: [lot()],
    ...over,
  };
}

/** Phiếu kèm giá. */
export function pricedReceipt(over: Partial<ReceiptOwnerOut> = {}): ReceiptOwnerOut {
  return {
    ...receipt(),
    total_amount: 5422500,
    lines: [{ ...lot(), unit_price: 45000, amount: 5422500 }],
    ...over,
  };
}
