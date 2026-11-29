/** Nạp dữ liệu cho danh sách và trang in phiếu xuất từ máy chủ Astro. Chỉ GET; lệnh hủy do trình
 *  duyệt gửi. */

import { getJson } from "../../catalog-suppliers/server";
import { loadPrintSettings, type PrintSettings } from "../shared/print-settings";
import { type ListFilter, listApiQuery } from "./query";
import type { CustomerOption, CustomerPage, Issue, IssuePage, IssuePrint } from "./types";

const CUSTOMER_PAGE_SIZE = 200;

export type ListData =
  | { kind: "ok"; page: IssuePage; customers: CustomerOption[] }
  | { kind: "unauthorized" }
  | { kind: "unavailable" };

/** Khách cho ô lọc, gồm cả khách đã ngừng dùng vì phiếu cũ vẫn còn. Lấy hết mọi trang. */
async function loadCustomerOptions(
  request: Request,
  fetcher: typeof fetch,
): Promise<CustomerOption[] | "unauthorized" | "unavailable"> {
  const options: CustomerOption[] = [];
  for (let page = 1; ; page += 1) {
    const result = await getJson<CustomerPage>(
      request,
      "/customers",
      { page, page_size: CUSTOMER_PAGE_SIZE },
      fetcher,
    );
    if (result.kind === "unauthorized") return "unauthorized";
    if (result.kind !== "ok") return "unavailable";
    for (const c of result.data.items) {
      options.push({ id: c.id, label: c.phone ? `${c.name} (${c.phone})` : c.name });
    }
    if (result.data.items.length === 0 || options.length >= result.data.total) return options;
  }
}

export async function loadIssueList(
  request: Request,
  filter: ListFilter,
  fetcher: typeof fetch = fetch,
): Promise<ListData> {
  const [issues, customers] = await Promise.all([
    getJson<IssuePage>(request, "/issues", listApiQuery(filter), fetcher),
    loadCustomerOptions(request, fetcher),
  ]);
  if (issues.kind === "unauthorized" || customers === "unauthorized") {
    return { kind: "unauthorized" };
  }
  if (issues.kind !== "ok" || customers === "unavailable") return { kind: "unavailable" };
  return { kind: "ok", page: issues.data, customers };
}

export type PrintData =
  | { kind: "ok"; print: IssuePrint; settings: PrintSettings }
  /** Phiếu đã hủy thì API không trả dữ liệu in. */
  | { kind: "cancelled"; code: string }
  | { kind: "not_found" }
  | { kind: "unauthorized" }
  | { kind: "unavailable" };

export async function loadIssuePrint(
  request: Request,
  issueId: number,
  fetcher: typeof fetch = fetch,
): Promise<PrintData> {
  const [print, settings] = await Promise.all([
    getJson<IssuePrint>(request, `/issues/${issueId}/print`, {}, fetcher),
    loadPrintSettings(request, fetcher),
  ]);
  if (print.kind === "ok") return { kind: "ok", print: print.data, settings };
  if (print.kind !== "unavailable") return { kind: print.kind };
  // 409 của phiếu đã hủy cũng về «unavailable»: đọc phiếu để nói đúng lý do.
  const issue = await getJson<Issue>(request, `/issues/${issueId}`, {}, fetcher);
  if (issue.kind === "ok" && issue.data.status === "CANCELLED") {
    return { kind: "cancelled", code: issue.data.code };
  }
  return { kind: "unavailable" };
}
