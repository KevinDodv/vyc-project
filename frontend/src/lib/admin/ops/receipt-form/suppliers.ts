/** Người bán trên phiếu nhập: luồng hàng, đồi, form «Người bán mới» (TK 5, 6.2; BR-03). */

import type { AreaNode, Commune, PlotOut, SupplierOut } from "./types";

export const GRID_SIZE = 12;
export const SEARCH_SIZE = 24;

/** Đường dẫn API của lưới nút: chưa gõ gì thì 12 người gần đây, có chữ thì tìm không phân biệt dấu. */
export function searchPath(q: string): string {
  const text = q.trim();
  if (!text) return `/suppliers?recent=${GRID_SIZE}`;
  const query = new URLSearchParams({ q: text, status: "ACTIVE", page_size: String(SEARCH_SIZE) });
  return `/suppliers?${query}`;
}

/** BR-03: chưa duyệt hoặc thương lái thì hàng chung, còn lại theo luồng của người bán. */
export function isGeneral(supplier: Pick<SupplierOut, "approved" | "kind" | "stream">): boolean {
  return !supplier.approved || supplier.kind === "TRADER" || supplier.stream !== "CONTROLLED";
}

export const GENERAL_TAG = "Hàng chung";
export const CONTROLLED_TAG = "Vùng kiểm soát";

export function areaLine(supplier: Pick<SupplierOut, "area_name" | "kind">): string {
  return supplier.kind === "TRADER" ? `${supplier.area_name} · thương lái` : supplier.area_name;
}

/** Đồi chọn sẵn: đồi mặc định, không có thì đồi đầu danh sách. */
export function defaultPlotId(plots: readonly PlotOut[]): number | null {
  return (plots.find((p) => p.is_default) ?? plots[0])?.id ?? null;
}

export function plotLine(plot: Pick<PlotOut, "area_name" | "planted_year">): string {
  const village = plot.area_name.split(",")[0] ?? plot.area_name;
  return plot.planted_year ? `${village} · trồng ${plot.planted_year}` : village;
}

/** Cây Tỉnh › Xã › Thôn thành danh sách xã đang dùng kèm thôn đang dùng. */
export function communesFrom(tree: readonly AreaNode[]): Commune[] {
  const out: Commune[] = [];
  const walk = (nodes: readonly AreaNode[]): void => {
    for (const node of nodes) {
      if (node.status !== "ACTIVE") continue;
      if (node.level === "COMMUNE") {
        const villages = (node.children ?? [])
          .filter((child) => child.status === "ACTIVE" && child.level === "VILLAGE")
          .map((child) => ({ id: child.id, name: child.name }));
        out.push({ id: node.id, name: node.name, villages });
      } else {
        walk(node.children ?? []);
      }
    }
  };
  walk(tree);
  return out;
}

export type NewSupplier = {
  name: string;
  kind: "FAMILY" | "FARMER" | "TRADER" | null;
  communeId: number | null;
  villageId: number | null;
};

export const EMPTY_NEW_SUPPLIER: NewSupplier = {
  name: "",
  kind: null,
  communeId: null,
  villageId: null,
};

export type NewSupplierBody = { name: string; kind: string; area_id: number };

/** Gia đình, hộ dân bắt buộc chọn thôn; thương lái được dừng ở cấp xã (API cũng vậy). */
export function newSupplierBody(
  draft: NewSupplier,
): { ok: true; body: NewSupplierBody } | { ok: false; message: string } {
  const name = draft.name.trim();
  if (!name) return { ok: false, message: "Gõ tên người bán" };
  if (!draft.kind) return { ok: false, message: "Chọn kiểu người bán" };
  if (draft.communeId === null) return { ok: false, message: "Chọn xã" };
  const areaId = draft.villageId ?? (draft.kind === "TRADER" ? draft.communeId : null);
  if (areaId === null) return { ok: false, message: "Chọn thôn" };
  return { ok: true, body: { name, kind: draft.kind, area_id: areaId } };
}
