/** Nạp dữ liệu cho danh sách và trang in phiếu nhập từ máy chủ Astro. Chỉ GET; lệnh hủy do trình
 *  duyệt gửi. */

import { getJson } from "../../catalog-suppliers/server";
import { loadPrintSettings, type PrintSettings } from "../shared/print-settings";
import { type ListFilter, listApiQuery } from "./query";
import type { ReceiptOut, ReceiptPage, ReceiptPrint, SupplierOption, SupplierPage } from "./types";

const SUPPLIER_PAGE_SIZE = 200;
const MAX_SUPPLIER_PAGES = 20;

export type ListData =
  | { kind: "ok"; page: ReceiptPage; suppliers: SupplierOption[] }
  | { kind: "unauthorized" }
  | { kind: "unavailable" };

/** Người bán cho ô lọc, gồm cả người đã ngừng dùng vì phiếu cũ vẫn còn. API xếp sẵn theo tên. */
async function loadSupplierOptions(
  request: Request,
  fetcher: typeof fetch,
): Promise<SupplierOption[] | "unauthorized" | "unavailable"> {
  const options: SupplierOption[] = [];
  for (let page = 1; page <= MAX_SUPPLIER_PAGES; page += 1) {
    const result = await getJson<SupplierPage>(
      request,
      "/suppliers",
      { page, page_size: SUPPLIER_PAGE_SIZE },
      fetcher,
    );
    if (result.kind === "unauthorized") return "unauthorized";
    if (result.kind !== "ok") return "unavailable";
    for (const s of result.data.items) {
      options.push({ id: s.id, label: `${s.name} (${s.area_name})` });
    }
    if (page * SUPPLIER_PAGE_SIZE >= result.data.total) break;
  }
  return options;
}

export async function loadReceiptList(
  request: Request,
  filter: ListFilter,
  fetcher: typeof fetch = fetch,
): Promise<ListData> {
  const [receipts, suppliers] = await Promise.all([
    getJson<ReceiptPage>(request, "/receipts", listApiQuery(filter), fetcher),
    loadSupplierOptions(request, fetcher),
  ]);
  if (receipts.kind === "unauthorized" || suppliers === "unauthorized") {
    return { kind: "unauthorized" };
  }
  if (receipts.kind !== "ok" || suppliers === "unavailable") return { kind: "unavailable" };
  return { kind: "ok", page: receipts.data, suppliers };
}

export type PrintData =
  | { kind: "ok"; print: ReceiptPrint; settings: PrintSettings }
  /** Phiếu đã hủy thì API không trả dữ liệu in. */
  | { kind: "cancelled"; code: string }
  | { kind: "not_found" }
  | { kind: "unauthorized" }
  | { kind: "unavailable" };

export async function loadReceiptPrint(
  request: Request,
  receiptId: number,
  fetcher: typeof fetch = fetch,
): Promise<PrintData> {
  const [print, settings] = await Promise.all([
    getJson<ReceiptPrint>(request, `/receipts/${receiptId}/print`, {}, fetcher),
    loadPrintSettings(request, fetcher),
  ]);
  if (print.kind === "ok") return { kind: "ok", print: print.data, settings };
  if (print.kind !== "unavailable") return { kind: print.kind };
  const receipt = await getJson<ReceiptOut>(request, `/receipts/${receiptId}`, {}, fetcher);
  if (receipt.kind === "ok" && receipt.data.status === "CANCELLED") {
    return { kind: "cancelled", code: receipt.data.code };
  }
  return { kind: "unavailable" };
}
