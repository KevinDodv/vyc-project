/** Huy hiệu «N người bán chờ duyệt» trên trang chủ của chủ doanh nghiệp (TK mục 5, AC-04). */

import { parseListQuery } from "../catalog";
import { loadSupplierList, type SupplierListData } from "../catalog-suppliers/loaders";
import { PENDING_PATH } from "../catalog-suppliers/suppliers";

export type PendingBadge = { label: string; href: string };

/** `null` = không hiện: không còn ai chờ, hoặc chưa lấy được số (API lỗi, hết phiên). */
export function pendingBadge(data: SupplierListData): PendingBadge | null {
  if (data.kind !== "ok" || !data.waiting) return null;
  return { label: `${data.waiting} người bán chờ duyệt`, href: PENDING_PATH };
}

/** Chỉ OWNER mới thấy huy hiệu; vai khác không gọi API. */
export async function loadPendingBadge(
  request: Request,
  role: string | undefined,
): Promise<PendingBadge | null> {
  if (role !== "OWNER") return null;
  return pendingBadge(await loadSupplierList(request, parseListQuery(new URLSearchParams()), true));
}
