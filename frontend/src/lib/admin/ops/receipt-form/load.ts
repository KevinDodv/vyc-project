/** Nạp dữ liệu cho trang lập, sửa phiếu nhập từ máy chủ Astro. Chỉ GET; lệnh ghi do trình duyệt gửi. */

import { type FetchOutcome, getJson } from "../../catalog-suppliers/server";
import { editPermission } from "./save";
import { communesFrom, GRID_SIZE } from "./suppliers";
import type {
  AreaNode,
  Boot,
  DraftLine,
  MaterialOut,
  PriceSheetOut,
  ReceiptOut,
  ReceiptOwnerOut,
  Role,
  SettingsOut,
  SupplierOut,
  SupplierPage,
} from "./types";

export type LoadResult =
  | { kind: "ok"; boot: Boot }
  /** Phiếu không sửa được (BR-05): trang chỉ hiện câu này. */
  | { kind: "locked"; code: string; message: string }
  | { kind: "not_found" }
  | { kind: "unauthorized" }
  | { kind: "unavailable" };

type Get = <T>(path: string, query?: Record<string, string | number>) => Promise<FetchOutcome<T>>;

const getter =
  (request: Request, fetcher: typeof fetch): Get =>
  <T>(path: string, query: Record<string, string | number> = {}) =>
    getJson<T>(request, path, query, fetcher);

function failure(results: ReadonlyArray<FetchOutcome<unknown>>): LoadResult | null {
  if (results.some((r) => r.kind === "unauthorized")) return { kind: "unauthorized" };
  return results.some((r) => r.kind !== "ok") ? { kind: "unavailable" } : null;
}

function board(sheet: PriceSheetOut): Boot["board"] {
  return sheet.items.map((cell) => ({
    gradeId: cell.grade_id,
    price: cell.buy_price,
    effectiveDate: cell.effective_date,
  }));
}

export async function loadNewReceipt(
  request: Request,
  role: Role,
  fetcher: typeof fetch = fetch,
): Promise<LoadResult> {
  const get = getter(request, fetcher);
  const [materials, prices, settings, recent, areas] = await Promise.all([
    get<MaterialOut[]>("/materials"),
    get<PriceSheetOut>("/prices"),
    get<SettingsOut>("/settings"),
    get<SupplierPage>("/suppliers", { recent: GRID_SIZE }),
    get<AreaNode[]>("/areas"),
  ]);
  const failed = failure([materials, prices, settings, recent, areas]);
  if (failed) return failed;
  if (
    materials.kind !== "ok" ||
    prices.kind !== "ok" ||
    settings.kind !== "ok" ||
    recent.kind !== "ok" ||
    areas.kind !== "ok"
  ) {
    return { kind: "unavailable" };
  }
  return {
    kind: "ok",
    boot: {
      role,
      materials: materials.data,
      board: board(prices.data),
      priceDate: prices.data.date,
      deviationPct: settings.data.price_deviation_pct,
      recent: recent.data.items,
      communes: communesFrom(areas.data),
      receipt: null,
      supplier: null,
    },
  };
}

/** Các lô còn hiệu lực thành dòng đang sửa. null khi API không trả giá (không có quyền xem). */
export function draftLines(receipt: ReceiptOut | ReceiptOwnerOut): DraftLine[] | null {
  const out: DraftLine[] = [];
  for (const lot of receipt.lines) {
    if (lot.status === "CANCELLED") continue;
    if (!("unit_price" in lot) || typeof lot.unit_price !== "number") return null;
    out.push({
      key: out.length + 1,
      id: lot.id,
      materialId: lot.material_id,
      materialName: lot.material_name,
      gradeId: lot.grade_id,
      gradeName: lot.grade_name,
      weightKg: lot.weight_kg,
      unitPrice: lot.unit_price,
    });
  }
  return out;
}

export async function loadEditReceipt(
  request: Request,
  user: { id: number; role: Role },
  receiptId: number,
  fetcher: typeof fetch = fetch,
  now: Date = new Date(),
): Promise<LoadResult> {
  const get = getter(request, fetcher);
  const found = await get<ReceiptOut | ReceiptOwnerOut>(`/receipts/${receiptId}`);
  if (found.kind !== "ok") return { kind: found.kind };
  const receipt = found.data;
  const permission = editPermission(receipt, user, now);
  if (!permission.ok) return { kind: "locked", code: receipt.code, message: permission.message };
  const lines = draftLines(receipt);
  if (!lines) {
    return { kind: "locked", code: receipt.code, message: "Bạn không có quyền sửa phiếu này" };
  }
  const [materials, prices, settings, supplier] = await Promise.all([
    get<MaterialOut[]>("/materials"),
    get<PriceSheetOut>("/prices", { date: receipt.receipt_date }),
    get<SettingsOut>("/settings"),
    get<SupplierOut>(`/suppliers/${receipt.supplier_id}`),
  ]);
  const failed = failure([materials, prices, settings, supplier]);
  if (failed) return failed;
  if (
    materials.kind !== "ok" ||
    prices.kind !== "ok" ||
    settings.kind !== "ok" ||
    supplier.kind !== "ok"
  ) {
    return { kind: "unavailable" };
  }
  return {
    kind: "ok",
    boot: {
      role: user.role,
      materials: materials.data,
      board: board(prices.data),
      priceDate: receipt.receipt_date,
      deviationPct: settings.data.price_deviation_pct,
      recent: [],
      communes: [],
      receipt: {
        id: receipt.id,
        code: receipt.code,
        receiptDate: receipt.receipt_date,
        plotId: receipt.plot_id,
        note: receipt.note ?? "",
        needsReason: permission.needsReason,
        lines,
      },
      supplier: supplier.data,
    },
  };
}
