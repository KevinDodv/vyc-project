/** Kiểu dữ liệu của màn danh sách và trang in phiếu nhập (TK 6.2), lấy theo lib/api/v1.d.ts. */

import type { components } from "../../../api/v1";

type Schemas = components["schemas"];

export type ReceiptOut = Schemas["ReceiptOut"];
export type ReceiptOwnerOut = Schemas["ReceiptOwnerOut"];
export type ReceiptPage = Schemas["Page_ReceiptOut_"] | Schemas["Page_ReceiptOwnerOut_"];
export type ReceiptPrint = Schemas["ReceiptPrintOut"] | Schemas["ReceiptPrintOwnerOut"];
export type SupplierPage = Schemas["Page_SupplierOut_"];

export type User = { id: number; role: "OWNER" | "WORKSHOP" };

export type SupplierOption = { id: number; label: string };
