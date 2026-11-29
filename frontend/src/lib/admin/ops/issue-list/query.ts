/** Bộ lọc của danh sách phiếu xuất trên đường dẫn: `?from=&to=&customer_id=&page=`.
 *  Không có tham số thì không chặn ngày (menu ghi «Phiếu xuất», không phải «hôm nay»). */

import { parseId } from "../../catalog-suppliers/server";

export const LIST_PATH = "/quan-ly/phieu-xuat";
export const NEW_ISSUE_PATH = "/quan-ly/xuat-hang/que-kho";
export const PAGE_SIZE = 50;

export type ListFilter = {
  /** «2026-11-20», hoặc rỗng là không chặn đầu đó. */
  from: string;
  to: string;
  customerId: number | null;
  page: number;
};

function isDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(`${value}T00:00:00Z`);
  return !Number.isNaN(time) && new Date(time).toISOString().startsWith(value);
}

/** Ngày không đọc được coi như để trống. */
export function parseListFilter(params: URLSearchParams): ListFilter {
  const day = (name: string): string => {
    const value = params.get(name) ?? "";
    return isDate(value) ? value : "";
  };
  return {
    from: day("from"),
    to: day("to"),
    customerId: parseId(params.get("customer_id") ?? undefined),
    page: parseId(params.get("page") ?? undefined) ?? 1,
  };
}

/** Tham số cho `GET /issues`; giá trị rỗng được bỏ khi dựng URL. GĐ1 chỉ có phiếu quế khô. */
export function listApiQuery(filter: ListFilter): Record<string, string | number> {
  return {
    kind: "DRY_CINNAMON",
    from: filter.from,
    to: filter.to,
    customer_id: filter.customerId ?? "",
    page: filter.page,
    page_size: PAGE_SIZE,
  };
}

/** Đường dẫn của trang khác, giữ nguyên bộ lọc. */
export function pageHref(filter: ListFilter, page: number): string {
  const params = new URLSearchParams();
  if (filter.from) params.set("from", filter.from);
  if (filter.to) params.set("to", filter.to);
  if (filter.customerId !== null) params.set("customer_id", String(filter.customerId));
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return query ? `${LIST_PATH}?${query}` : LIST_PATH;
}

export function detailPath(issueId: number): string {
  return `${LIST_PATH}/${issueId}`;
}
