/** Dữ liệu ban đầu của màn lập phiếu xuất, đọc từ máy chủ Astro: người mua, nguyên liệu, giá bán hôm nay.
 *  Lô tồn do trình duyệt tải khi chọn nguyên liệu để luôn mới. */

import type { components } from "../../../api/v1";
import { type FetchOutcome, getJson } from "../../catalog-ph1a/server";
import { type Buyer, buildMaterials, type MaterialChoice, toBuyers } from "./model";

type CustomerPage = components["schemas"]["Page_CustomerOut_"];
type CustomerOut = components["schemas"]["CustomerOut"];
type MaterialOut = components["schemas"]["MaterialOut"];
type PriceSheetOut = components["schemas"]["PriceSheetOut"];

export type IssueFormData = { buyers: Buyer[]; materials: MaterialChoice[] };

const PAGE_SIZE = 200;

/** Lấy hết mọi trang: danh sách chọn người mua không được thiếu ai. */
async function loadCustomers(
  request: Request,
  fetcher: typeof fetch,
): Promise<FetchOutcome<CustomerOut[]>> {
  const all: CustomerOut[] = [];
  for (let page = 1; ; page++) {
    const result = await getJson<CustomerPage>(
      request,
      "/customers",
      { status: "ACTIVE", page: String(page), page_size: String(PAGE_SIZE) },
      fetcher,
    );
    if (result.kind !== "ok") return result;
    all.push(...result.data.items);
    if (result.data.items.length === 0 || all.length >= result.data.total) {
      return { kind: "ok", data: all };
    }
  }
}

export async function loadIssueForm(
  request: Request,
  fetcher: typeof fetch = fetch,
): Promise<FetchOutcome<IssueFormData>> {
  const [customers, materials, prices] = await Promise.all([
    loadCustomers(request, fetcher),
    getJson<MaterialOut[]>(request, "/materials", {}, fetcher),
    getJson<PriceSheetOut>(request, "/prices", {}, fetcher),
  ]);
  for (const result of [customers, materials, prices]) {
    if (result.kind === "unauthorized") return result;
  }
  if (customers.kind !== "ok" || materials.kind !== "ok" || prices.kind !== "ok") {
    return { kind: "unavailable" };
  }
  return {
    kind: "ok",
    data: {
      buyers: toBuyers(customers.data),
      materials: buildMaterials(materials.data, prices.data.items),
    },
  };
}
