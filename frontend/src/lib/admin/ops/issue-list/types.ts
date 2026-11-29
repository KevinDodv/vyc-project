/** Kiểu dữ liệu của danh sách, chi tiết và trang in phiếu xuất (TK 6.3), lấy theo lib/api/v1.d.ts. */

import type { components } from "../../../api/v1";

type Schemas = components["schemas"];

export type IssueOut = Schemas["IssueOut"];
export type IssueOwnerOut = Schemas["IssueOwnerOut"];
export type Issue = IssueOut | IssueOwnerOut;
export type IssueLine = Issue["lines"][number];
export type IssuePage = Schemas["Page_IssueOut_"] | Schemas["Page_IssueOwnerOut_"];
export type IssuePrint = Schemas["IssuePrintOut"] | Schemas["IssuePrintOwnerOut"];
export type CustomerPage = Schemas["Page_CustomerOut_"];

export type User = { id: number; role: "OWNER" | "WORKSHOP" };

export type CustomerOption = { id: number; label: string };
