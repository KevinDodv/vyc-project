/** Dữ liệu mẫu dùng chung cho vitest của thư mục này. */

import type { BoardCell, Boot, DraftLine, MaterialOut, PlotOut, SupplierOut } from "./types";

const STAMP = "2026-11-20T01:00:00Z";

const grade = (id: number, materialId: number, rank: number) => ({
  id,
  material_id: materialId,
  rank,
  name: `Loại ${rank}`,
  status: "ACTIVE",
});

const material = (id: number, name: string, grades: number[]): MaterialOut => ({
  id,
  code: `NL${id}`,
  name,
  goods_type_id: 1,
  image_url: null,
  sort_order: id,
  status: "ACTIVE",
  grades: grades.map((gradeId, index) => grade(gradeId, id, index + 1)),
  created_at: STAMP,
  updated_at: STAMP,
});

export const MATERIALS: MaterialOut[] = [
  material(1, "Vỏ quế", [11, 12, 13]),
  material(2, "Quế vụn", [21]),
];

export const BOARD: BoardCell[] = [
  { gradeId: 11, price: 45000, effectiveDate: "2026-11-20" },
  { gradeId: 12, price: 38000, effectiveDate: "2026-11-20" },
  { gradeId: 13, price: null, effectiveDate: null },
  { gradeId: 21, price: 18000, effectiveDate: "2026-11-20" },
];

export function line(over: Partial<DraftLine> = {}): DraftLine {
  return {
    key: 1,
    id: null,
    materialId: 1,
    materialName: "Vỏ quế",
    gradeId: 11,
    gradeName: "Loại 1",
    weightKg: "10.00",
    unitPrice: 45000,
    ...over,
  };
}

export function supplier(over: Partial<SupplierOut> = {}): SupplierOut {
  return {
    id: 1,
    code: "NCC-CQ-001",
    name: "Nguyễn Văn A",
    kind: "FARMER",
    phone: null,
    area_id: 31,
    area_name: "Thôn 3, Châu Quế",
    stream: "CONTROLLED",
    public_consent: false,
    approved: true,
    status: "ACTIVE",
    plots_count: 1,
    created_at: STAMP,
    updated_at: STAMP,
    ...over,
  };
}

export function plot(id: number, over: Partial<PlotOut> = {}): PlotOut {
  return {
    id,
    code: `D-CQ-001-0${id}`,
    supplier_id: 1,
    area_id: 31,
    area_name: "Thôn 3, Châu Quế",
    area_ha: null,
    planted_year: 2012,
    lat: null,
    lng: null,
    photo_urls: [],
    is_default: false,
    status: "ACTIVE",
    created_at: STAMP,
    updated_at: STAMP,
    ...over,
  };
}

export function boot(over: Partial<Boot> = {}): Boot {
  return {
    role: "WORKSHOP",
    materials: MATERIALS,
    board: BOARD,
    priceDate: "2026-11-20",
    deviationPct: 20,
    recent: [supplier()],
    communes: [
      { id: 3, name: "Châu Quế", villages: [{ id: 31, name: "Thôn 3" }] },
      { id: 4, name: "Mậu A", villages: [] },
    ],
    receipt: null,
    supplier: null,
    ...over,
  };
}
