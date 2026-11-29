/** Dữ liệu của màn tồn kho, đọc từ máy chủ Astro: bảng tồn và (khi bấm một ô) các lô của ô đó kèm mã đồi. */

import type { components } from "../../../api/v1";
import { type FetchOutcome, getJson } from "../../catalog-ph1a/server";
import { cellOf, type Selection, type Stock, type StockRow, type Stream } from "./model";

type LotOut = components["schemas"]["MaterialLotOut"];
type PlotOut = components["schemas"]["PlotOut"];

/** `plotCode`: chuỗi rỗng khi lô không gắn đồi, null khi không tải được mã đồi. */
export type LotRow = {
  code: string;
  receiptDate: string;
  supplierName: string;
  plotCode: string | null;
  weightKg: string;
};

export type LotList = {
  row: StockRow;
  stream: Stream;
  /** null: không tải được danh sách lô; bảng tồn vẫn hiện. */
  lots: LotRow[] | null;
};

export type InventoryData = { stock: Stock; selected: LotList | null };

/** Mã đồi theo id, gom từ các người bán có lô gắn đồi. Một người bán lỗi chỉ thiếu đồi của người đó. */
async function loadPlotCodes(
  request: Request,
  lots: LotOut[],
  fetcher: typeof fetch,
): Promise<FetchOutcome<Map<number, string>>> {
  const suppliers = new Set(lots.filter((lot) => lot.plot_id !== null).map((l) => l.supplier_id));
  const results = await Promise.all(
    [...suppliers].map((id) => getJson<PlotOut[]>(request, `/suppliers/${id}/plots`, {}, fetcher)),
  );
  const codes = new Map<number, string>();
  for (const result of results) {
    if (result.kind === "unauthorized") return result;
    if (result.kind === "ok") for (const plot of result.data) codes.set(plot.id, plot.code);
  }
  return { kind: "ok", data: codes };
}

async function loadLots(
  request: Request,
  { gradeId, stream }: Selection,
  fetcher: typeof fetch,
): Promise<FetchOutcome<LotRow[]>> {
  const lots = await getJson<LotOut[]>(
    request,
    "/material-lots",
    { status: "IN_STOCK", grade_id: String(gradeId), stream },
    fetcher,
  );
  if (lots.kind !== "ok") return lots;
  const plots = await loadPlotCodes(request, lots.data, fetcher);
  if (plots.kind !== "ok") return plots;
  return {
    kind: "ok",
    data: lots.data.map((lot) => ({
      code: lot.code,
      receiptDate: lot.receipt_date,
      supplierName: lot.supplier_name,
      plotCode: lot.plot_id === null ? "" : (plots.data.get(lot.plot_id) ?? null),
      weightKg: lot.weight_kg,
    })),
  };
}

export async function loadInventory(
  request: Request,
  selection: Selection | null,
  fetcher: typeof fetch = fetch,
): Promise<FetchOutcome<InventoryData>> {
  const stock = await getJson<Stock>(request, "/inventory/materials", {}, fetcher);
  if (stock.kind !== "ok") return stock;

  const row = selection && stock.data.rows.find((r) => r.grade_id === selection.gradeId);
  if (!selection || !row) return { kind: "ok", data: { stock: stock.data, selected: null } };

  const { stream } = selection;
  // Ô trống (đường dẫn cũ sau khi bán hết) thì không cần gọi thêm.
  const lots: FetchOutcome<LotRow[]> =
    cellOf(row, stream).lot_count === 0
      ? { kind: "ok", data: [] }
      : await loadLots(request, selection, fetcher);
  if (lots.kind === "unauthorized") return lots;
  return {
    kind: "ok",
    data: {
      stock: stock.data,
      selected: { row, stream, lots: lots.kind === "ok" ? lots.data : null },
    },
  };
}
