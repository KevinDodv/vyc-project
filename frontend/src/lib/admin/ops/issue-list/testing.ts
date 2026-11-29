/** Dữ liệu mẫu cho test của danh sách, chi tiết và trang in phiếu xuất. */

import type { IssueOut, IssueOwnerOut, User } from "./types";

export const NOW = new Date("2026-11-20T03:00:00Z");
export const TODAY = "2026-11-20";
export const WORKSHOP: User = { id: 2, role: "WORKSHOP" };
export const OWNER: User = { id: 1, role: "OWNER" };

type PlainLine = IssueOut["lines"][number];
type PricedLine = IssueOwnerOut["lines"][number];

export function line(over: Partial<PlainLine> = {}): PlainLine {
  return {
    id: 21,
    line_no: 1,
    material_id: 1,
    material_name: "Vỏ quế",
    grade_id: 2,
    grade_rank: 2,
    grade_name: "Loại 2",
    weight_kg: "1180.00",
    lots: [
      {
        id: 11,
        code: "NL-2611-0007",
        grade_id: 1,
        grade_rank: 1,
        grade_name: "Loại 1",
        graded_from: 1,
        weight_kg: "1250.00",
        stream: "GENERAL",
      },
    ],
    ...over,
  };
}

/** Phiếu như WORKSHOP nhận khi không được xem giá. */
export function issue(over: Partial<IssueOut> = {}): IssueOut {
  return {
    id: 5,
    code: "PX-261120-005",
    issue_date: TODAY,
    kind: "DRY_CINNAMON",
    customer_id: 7,
    customer_code: "KH-0007",
    customer_name: "Công ty Xuất khẩu (mẫu)",
    customer_phone: "0900000000",
    customer_address: "Yên Bái",
    channel: "EXPORTER",
    total_kg: "1180.00",
    status: "SAVED",
    cancel_reason: null,
    created_by_id: WORKSHOP.id,
    created_by_name: "Thủ kho (mẫu)",
    created_at: "2026-11-20T01:00:00Z",
    updated_at: "2026-11-20T01:00:00Z",
    lines: [line()],
    ...over,
  };
}

export function pricedLine(over: Partial<PricedLine> = {}): PricedLine {
  return {
    ...line(),
    unit_price: 50000,
    amount: 59000000,
    bought_weight_kg: "1250.00",
    sell_ratio_pct: "94.4",
    ...over,
  };
}

/** Phiếu kèm giá và tỷ lệ cân. */
export function pricedIssue(over: Partial<IssueOwnerOut> = {}): IssueOwnerOut {
  return { ...issue(), total_amount: 59000000, lines: [pricedLine()], ...over };
}
