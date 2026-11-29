/** Phiếu từ API thành dữ liệu hiển thị, kèm việc được làm theo BR-06. */

import { CHANNEL_LABEL, printPath } from "../issue-form/model";
import { formatDate, formatKg, formatVnd } from "../shared/format";
import { detailPath } from "./query";
import type { Issue, IssueLine, User } from "./types";

export const CANCEL_PAST_DAY = "Chỉ chủ doanh nghiệp được hủy phiếu ngày trước";
export const CANCEL_OTHERS = "Bạn chỉ hủy được phiếu do mình lập";

/** Ngày theo giờ Việt Nam, dạng «2026-11-20». */
export function vnDate(value: string | Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" }).format(new Date(value));
}

export function channelLabel(channel: string): string {
  return (CHANNEL_LABEL as Record<string, string>)[channel] ?? channel;
}

export type CancelPermission =
  | { kind: "allowed"; needsReason: boolean }
  /** Câu chữ xám thay cho nút. */
  | { kind: "blocked"; message: string }
  /** Phiếu đã hủy: không còn gì để làm. */
  | { kind: "none" };

/** Chỉ để ẩn hiện nút: máy chủ kiểm lại quyền khi hủy. Thứ tự xét giống `cancel_issue`. */
export function cancelPermission(
  issue: Pick<Issue, "status" | "created_at" | "created_by_id">,
  user: User,
  now: Date = new Date(),
): CancelPermission {
  if (issue.status !== "SAVED") return { kind: "none" };
  const sameDay = vnDate(issue.created_at) === vnDate(now);
  if (user.role !== "OWNER") {
    if (!sameDay) return { kind: "blocked", message: CANCEL_PAST_DAY };
    if (issue.created_by_id !== user.id) return { kind: "blocked", message: CANCEL_OTHERS };
  }
  return { kind: "allowed", needsReason: !sameDay };
}

export type IssueRow = {
  id: number;
  code: string;
  detailHref: string;
  /** null: phiếu đã hủy, không in. */
  printHref: string | null;
  date: string;
  customerName: string;
  channel: string;
  totalKg: string;
  /** Chỉ có nghĩa với OWNER; trang của WORKSHOP không dựng cột này. */
  totalAmount: string;
  createdBy: string;
  cancelled: boolean;
  cancelReason: string | null;
};

export function toRow(issue: Issue): IssueRow {
  const cancelled = issue.status === "CANCELLED";
  return {
    id: issue.id,
    code: issue.code,
    detailHref: detailPath(issue.id),
    printHref: cancelled ? null : printPath(issue.id),
    date: formatDate(issue.issue_date),
    customerName: issue.customer_name,
    channel: channelLabel(issue.channel),
    totalKg: formatKg(issue.total_kg),
    totalAmount: formatVnd("total_amount" in issue ? issue.total_amount : null),
    createdBy: issue.created_by_name,
    cancelled,
    cancelReason: cancelled ? issue.cancel_reason : null,
  };
}

export type LotView = { code: string; boughtKg: string; note: string | null; general: boolean };

export type LineView = {
  no: number;
  material: string;
  grade: string;
  weight: string;
  /** null: API không trả giá cho người xem. */
  money: { price: string; amount: string } | null;
  /** Rỗng khi phiếu đã hủy: lô đã về kho. */
  lots: LotView[];
  /** «Cân lúc mua 1.250 kg → cân lúc bán 1.180 kg (94,4%)», chỉ cho OWNER (TK 6.3). */
  ratio: string | null;
};

function ratioLine(line: IssueLine): string | null {
  if (!("sell_ratio_pct" in line)) return null;
  const { bought_weight_kg: bought, sell_ratio_pct: pct, weight_kg: sold } = line;
  if (!bought || !pct) return null;
  const percent = pct.replace(".", ",");
  return `Cân lúc mua ${formatKg(bought)} kg → cân lúc bán ${formatKg(sold)} kg (${percent}%)`;
}

export function toLine(line: IssueLine, user: User): LineView {
  return {
    no: line.line_no,
    material: line.material_name,
    grade: line.grade_name,
    weight: formatKg(line.weight_kg),
    money:
      "amount" in line
        ? { price: formatVnd(line.unit_price), amount: formatVnd(line.amount) }
        : null,
    lots: line.lots.map((lot) => ({
      code: lot.code,
      boughtKg: formatKg(lot.weight_kg),
      note: lot.graded_from === null ? null : `mua là loại ${lot.graded_from}`,
      general: lot.stream === "GENERAL",
    })),
    // Xưởng đang lập phiếu cũng nhận số này từ API, nhưng TK chỉ hiện dòng phụ cho chủ.
    ratio: user.role === "OWNER" ? ratioLine(line) : null,
  };
}
