/** Bộ lọc của danh sách phiếu nhập trên đường dẫn: `?from=&to=&supplier_id=&page=`. */

import { parseId } from "../../catalog-suppliers/server";

export const LIST_PATH = "/quan-ly/phieu-nhap";
export const PAGE_SIZE = 50;

export type ListFilter = {
  /** «2026-11-20», hoặc rỗng là không chặn đầu đó. */
  from: string;
  to: string;
  supplierId: number | null;
  page: number;
};

function isDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(`${value}T00:00:00Z`);
  return !Number.isNaN(time) && new Date(time).toISOString().startsWith(value);
}

/** Không có tham số ngày (mở từ trang chủ «Phiếu nhập hôm nay») thì xem hôm nay. Có tham số nhưng
 *  để trống thì không chặn ngày. Ngày không đọc được coi như để trống. */
export function parseListFilter(params: URLSearchParams, today: string): ListFilter {
  const day = (name: string): string => {
    const value = params.get(name);
    if (value === null) return params.has("from") || params.has("to") ? "" : today;
    return isDate(value) ? value : "";
  };
  return {
    from: day("from"),
    to: day("to"),
    supplierId: parseId(params.get("supplier_id") ?? undefined),
    page: parseId(params.get("page") ?? undefined) ?? 1,
  };
}

/** Tham số cho `GET /receipts`; giá trị rỗng được bỏ khi dựng URL. */
export function listApiQuery(filter: ListFilter): Record<string, string | number> {
  return {
    from: filter.from,
    to: filter.to,
    supplier_id: filter.supplierId ?? "",
    page: filter.page,
    page_size: PAGE_SIZE,
  };
}

/** Đường dẫn của trang khác, giữ nguyên bộ lọc (kể cả ô ngày để trống). */
export function pageHref(filter: ListFilter, page: number): string {
  const params = new URLSearchParams({ from: filter.from, to: filter.to });
  if (filter.supplierId !== null) params.set("supplier_id", String(filter.supplierId));
  if (page > 1) params.set("page", String(page));
  return `${LIST_PATH}?${params}`;
}
