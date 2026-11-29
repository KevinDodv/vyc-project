/** Kiểu dữ liệu của màn lập, sửa phiếu nhập quế (TK 6.2), lấy theo lib/api/v1.d.ts. */

import type { components } from "../../../api/v1";

type Schemas = components["schemas"];

export type SupplierOut = Schemas["SupplierOut"];
export type SupplierSavedOut = Schemas["SupplierSavedOut"];
export type PlotOut = Schemas["PlotOut"];
export type AreaNode = Schemas["AreaNode"];
export type MaterialOut = Schemas["MaterialOut"];
export type PriceSheetOut = Schemas["PriceSheetOut"];
export type SettingsOut = Schemas["SettingsOut"];
export type ReceiptOut = Schemas["ReceiptOut"];
export type ReceiptOwnerOut = Schemas["ReceiptOwnerOut"];
export type ReceiptSavedOut = Schemas["ReceiptSavedOut"];
export type SupplierPage = Schemas["Page_SupplierOut_"];

export type Role = "OWNER" | "WORKSHOP";

export type Commune = { id: number; name: string; villages: Array<{ id: number; name: string }> };

/** Giá mua hiệu lực của một hạng tại ngày phiếu. `price` null: hạng chưa từng có giá. */
export type BoardCell = { gradeId: number; price: number | null; effectiveDate: string | null };

/** Một dòng đang lập. `id` là id lô đã có (khi sửa phiếu), null là dòng mới. */
export type DraftLine = {
  key: number;
  id: number | null;
  materialId: number;
  materialName: string;
  gradeId: number;
  gradeName: string;
  /** Chuỗi đúng 2 số lẻ, ví dụ «120.50». */
  weightKg: string;
  unitPrice: number;
};

/** Phiếu đang sửa. */
export type EditingReceipt = {
  id: number;
  code: string;
  receiptDate: string;
  plotId: number | null;
  note: string;
  /** Phiếu đã qua ngày lập: chủ doanh nghiệp phải ghi lý do (BR-05). */
  needsReason: boolean;
  lines: DraftLine[];
};

/** Dữ liệu máy chủ Astro nạp sẵn, truyền xuống trình duyệt qua `data-boot`. */
export type Boot = {
  role: Role;
  /** Gồm cả nguyên liệu, hạng đã ngừng dùng; nút bấm chỉ hiện thứ đang dùng. */
  materials: MaterialOut[];
  board: BoardCell[];
  /** Ngày của phiếu (phiếu mới: hôm nay theo máy chủ). */
  priceDate: string;
  deviationPct: number;
  /** Lưới người bán gần đây; phiếu đang sửa thì rỗng. */
  recent: SupplierOut[];
  communes: Commune[];
  /** null: lập phiếu mới. */
  receipt: EditingReceipt | null;
  /** Người bán của phiếu đang sửa. */
  supplier: SupplierOut | null;
};
