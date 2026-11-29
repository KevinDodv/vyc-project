import { describe, expect, it } from "vitest";
import { ApiRequestError } from "../../../../scripts/admin/api";
import { loadEditReceipt, loadNewReceipt } from "./load";
import {
  blockOnSave,
  CHECK_BEFORE_RETRY,
  createBody,
  editPermission,
  missingForSave,
  patchBody,
  saveErrorMessage,
} from "./save";
import {
  communesFrom,
  defaultPlotId,
  isGeneral,
  newSupplierBody,
  plotLine,
  searchPath,
} from "./suppliers";
import { line, plot, supplier } from "./testing";
import type { AreaNode, ReceiptOwnerOut } from "./types";

describe("thân request", () => {
  it("AC-01: POST gửi số cân dạng chuỗi và đơn giá đang hiện; 1 đồi thì không gửi plot_id", () => {
    expect(
      createBody({
        supplierId: 7,
        plotId: null,
        note: "  ",
        lines: [line({ weightKg: "120.50" })],
      }),
    ).toEqual({
      supplier_id: 7,
      note: null,
      lines: [{ material_id: 1, grade_id: 11, weight_kg: "120.50", unit_price: 45000 }],
    });
    expect(createBody({ supplierId: 7, plotId: 2, note: " ướt ", lines: [] })).toMatchObject({
      plot_id: 2,
      note: "ướt",
    });
  });

  it("PATCH giữ id dòng cũ, chỉ gửi đồi khi đổi, lý do khi có", () => {
    const input = {
      plotId: 2,
      currentPlotId: 2,
      note: "",
      reason: " ",
      lines: [line({ id: 77 }), line({ key: 2 })],
    };
    const body = patchBody(input);
    expect(body).not.toHaveProperty("plot_id");
    expect(body).not.toHaveProperty("reason");
    expect(body.note).toBeNull();
    expect(body.lines[0]).toHaveProperty("id", 77);
    expect(body.lines[1]).not.toHaveProperty("id");
    expect(patchBody({ ...input, plotId: 3, reason: "cân lại" })).toMatchObject({
      plot_id: 3,
      reason: "cân lại",
    });
    expect(patchBody({ ...input, plotId: null })).not.toHaveProperty("plot_id");
  });
});

describe("điều kiện lưu", () => {
  const ready = { kind: "ready", count: 1, selected: 1 } as const;
  const base = { hasSupplier: true, plot: ready, plotRequired: true, lineCount: 1 };

  it("thiếu gì báo nấy", () => {
    expect(missingForSave({ ...base, hasSupplier: false })).toBe("Chọn người bán");
    expect(missingForSave({ ...base, plot: { kind: "loading" } })).toBe("Đang tải đồi quế");
    expect(missingForSave({ ...base, plot: { kind: "failed" } })).toBe("Chưa tải được đồi quế");
    expect(missingForSave({ ...base, lineCount: 0 })).toBe("Thêm ít nhất một dòng hàng");
    expect(missingForSave(base)).toBeNull();
  });

  it("từ 2 đồi mà chưa chọn thì chặn khi cần đồi", () => {
    const two = { kind: "ready", count: 2, selected: null } as const;
    expect(missingForSave({ ...base, plot: two })).toBe("Chọn đồi quế");
    expect(missingForSave({ ...base, plot: two, plotRequired: false })).toBeNull();
  });

  it("không để mất dòng đang gõ; phiếu ngày trước phải có lý do (BR-05)", () => {
    const clean = { editingLine: null, pendingWeight: "", needsReason: false, reason: "" };
    expect(blockOnSave(clean)).toBeNull();
    expect(blockOnSave({ ...clean, pendingWeight: "12" })).toContain("Số cân 12 chưa thêm");
    expect(blockOnSave({ ...clean, editingLine: 2, pendingWeight: "12" })).toContain(
      "Đang sửa dòng 2",
    );
    expect(blockOnSave({ ...clean, needsReason: true, reason: " " })).toContain("lý do");
    expect(blockOnSave({ ...clean, needsReason: true, reason: "cân lại" })).toBeNull();
  });
});

describe("lỗi khi lưu", () => {
  const conflict = new ApiRequestError(409, "LOT_NOT_IN_STOCK", "Lô NL-1 không còn trong kho");

  it("hiện nguyên message của máy chủ", () => {
    expect(saveErrorMessage(conflict, true)).toBe("Lô NL-1 không còn trong kho");
  });

  it("lỗi theo trường cũng hiện message", () => {
    const error = new ApiRequestError(400, "PLOT_REQUIRED", "Hãy chọn đồi", { field: "plot_id" });
    expect(saveErrorMessage(error, true)).toBe("Hãy chọn đồi");
  });

  it("mất mạng hoặc 5xx khi lập mới thì nhắc kiểm tra trước khi lưu lại", () => {
    expect(saveErrorMessage(new TypeError("Failed to fetch"), true)).toContain(CHECK_BEFORE_RETRY);
    expect(saveErrorMessage(new ApiRequestError(502, "HTTP_502", "Bận"), true)).toContain(
      CHECK_BEFORE_RETRY,
    );
    expect(saveErrorMessage(new TypeError("Failed to fetch"), false)).not.toContain(
      CHECK_BEFORE_RETRY,
    );
  });
});

const receipt: ReceiptOwnerOut = {
  id: 5,
  code: "PN-261120-001",
  receipt_date: "2026-11-20",
  supplier_id: 1,
  supplier_code: "NCC-CQ-001",
  supplier_name: "A",
  supplier_area_name: "Thôn 3, Châu Quế",
  plot_id: 1,
  plot_code: "D-1",
  total_kg: "10.00",
  total_amount: 450000,
  note: null,
  status: "SAVED",
  cancel_reason: null,
  created_by_id: 9,
  created_by_name: "Xưởng",
  // 23:30 ngày 20/11 giờ Việt Nam.
  created_at: "2026-11-20T16:30:00Z",
  updated_at: "2026-11-20T16:30:00Z",
  lines: [
    {
      id: 77,
      code: "NL-2611-0001",
      line_no: 1,
      material_id: 1,
      material_name: "Vỏ quế",
      grade_id: 11,
      grade_name: "Loại 1",
      weight_kg: "10.00",
      plot_id: 1,
      stream: "CONTROLLED",
      status: "IN_STOCK",
      unit_price: 45000,
      amount: 450000,
    },
  ],
};

describe("BR-05 quyền sửa phiếu", () => {
  const sameDay = new Date("2026-11-20T16:59:00Z");
  const nextDay = new Date("2026-11-20T17:01:00Z"); // đã sang 21/11 giờ Việt Nam
  const mine = { id: 9, role: "WORKSHOP" } as const;
  const owner = { id: 1, role: "OWNER" } as const;

  it("BR-05: xưởng chỉ sửa phiếu mình lập trong ngày (giờ VN)", () => {
    expect(editPermission(receipt, mine, sameDay)).toEqual({ ok: true, needsReason: false });
    expect(editPermission(receipt, mine, nextDay)).toEqual({
      ok: false,
      message: "Chỉ chủ doanh nghiệp được sửa phiếu ngày trước",
    });
    expect(editPermission(receipt, { ...mine, id: 2 }, sameDay)).toMatchObject({ ok: false });
  });

  it("BR-05: chủ sửa được phiếu ngày trước nhưng phải ghi lý do", () => {
    expect(editPermission(receipt, owner, nextDay)).toEqual({ ok: true, needsReason: true });
  });

  it("BR-05: phiếu đã huỷ hoặc lô không còn trong kho thì không sửa", () => {
    expect(editPermission({ ...receipt, status: "CANCELLED" }, owner, sameDay)).toMatchObject({
      ok: false,
    });
    const sold = { ...receipt, lines: [{ ...receipt.lines[0], status: "SOLD" }] };
    expect(editPermission(sold as ReceiptOwnerOut, owner, sameDay)).toEqual({
      ok: false,
      message: "Lô NL-2611-0001 không còn trong kho, không sửa được phiếu PN-261120-001",
    });
  });
});

describe("người bán và đồi", () => {
  it("lưới 12 người gần đây; gõ chữ thì tìm người đang dùng", () => {
    expect(searchPath("  ")).toBe("/suppliers?recent=12");
    expect(searchPath(" hùng ")).toBe("/suppliers?q=h%C3%B9ng&status=ACTIVE&page_size=24");
  });

  it("BR-03: chưa duyệt hoặc thương lái là hàng chung", () => {
    expect(isGeneral(supplier())).toBe(false);
    expect(isGeneral(supplier({ approved: false }))).toBe(true);
    expect(isGeneral(supplier({ kind: "TRADER" }))).toBe(true);
    expect(isGeneral(supplier({ stream: "GENERAL" }))).toBe(true);
  });

  it("đồi chọn sẵn là đồi mặc định", () => {
    expect(defaultPlotId([plot(1), plot(2, { is_default: true })])).toBe(2);
    expect(defaultPlotId([plot(1), plot(2)])).toBe(1);
    expect(defaultPlotId([])).toBeNull();
    expect(plotLine(plot(1))).toBe("Thôn 3 · trồng 2012");
    expect(plotLine(plot(1, { planted_year: null }))).toBe("Thôn 3");
  });

  it("AC-04: gia đình, hộ dân bắt buộc thôn; thương lái được chọn cả xã", () => {
    const draft = { name: " C ", kind: "FARMER", communeId: 3, villageId: null } as const;
    expect(newSupplierBody(draft)).toEqual({ ok: false, message: "Chọn thôn" });
    expect(newSupplierBody({ ...draft, villageId: 31 })).toEqual({
      ok: true,
      body: { name: "C", kind: "FARMER", area_id: 31 },
    });
    expect(newSupplierBody({ ...draft, kind: "TRADER" })).toMatchObject({
      ok: true,
      body: { area_id: 3 },
    });
    expect(newSupplierBody({ ...draft, name: " " }).ok).toBe(false);
    expect(newSupplierBody({ ...draft, kind: null }).ok).toBe(false);
    expect(newSupplierBody({ ...draft, communeId: null }).ok).toBe(false);
  });

  it("cây địa bàn thành xã kèm thôn đang dùng", () => {
    const node = (
      id: number,
      level: string,
      children: AreaNode[] = [],
      status = "ACTIVE",
    ): AreaNode => ({ id, level, name: `a${id}`, status, children }) as unknown as AreaNode;
    const tree = [
      node(1, "PROVINCE", [
        node(2, "COMMUNE", [node(3, "VILLAGE"), node(4, "VILLAGE", [], "INACTIVE")]),
        node(5, "COMMUNE", [], "INACTIVE"),
      ]),
    ];
    expect(communesFrom(tree)).toEqual([{ id: 2, name: "a2", villages: [{ id: 3, name: "a3" }] }]);
  });
});

describe("nạp dữ liệu trang", () => {
  const request = new Request("http://localhost/quan-ly/nhap-hang", {
    headers: { cookie: "sessionid=x" },
  });
  const respond = (routes: Record<string, unknown>, status = 200) => {
    const asked: string[] = [];
    const fetcher = (async (input: URL) => {
      const key = `${input.pathname.replace("/api/v1", "")}${input.search}`;
      asked.push(key);
      const body = routes[input.pathname.replace("/api/v1", "")];
      return new Response(JSON.stringify(body ?? {}), {
        status: body === undefined ? 404 : status,
      });
    }) as unknown as typeof fetch;
    return { fetcher, asked };
  };
  const routes = {
    "/materials": [],
    "/prices": {
      date: "2026-11-20",
      items: [{ grade_id: 11, buy_price: 45000, effective_date: "2026-11-19" }],
    },
    "/settings": { price_deviation_pct: 25 },
    "/suppliers": { items: [supplier()], total: 1, page: 1, page_size: 50 },
    "/areas": [],
    "/suppliers/1": supplier(),
    "/receipts/5": receipt,
  };

  it("phiếu mới: giá, ngưỡng lệch, 12 người bán gần đây", async () => {
    const { fetcher, asked } = respond(routes);
    const result = await loadNewReceipt(request, "WORKSHOP", fetcher);
    expect(result).toMatchObject({
      kind: "ok",
      boot: {
        priceDate: "2026-11-20",
        deviationPct: 25,
        board: [{ gradeId: 11, price: 45000, effectiveDate: "2026-11-19" }],
        receipt: null,
      },
    });
    expect(asked).toContain("/suppliers?recent=12");
  });

  it("thiếu một nguồn dữ liệu thì báo chưa tải được; 401 thì về đăng nhập", async () => {
    const { "/areas": _, ...partial } = routes;
    expect(await loadNewReceipt(request, "OWNER", respond(partial).fetcher)).toEqual({
      kind: "unavailable",
    });
    expect(await loadNewReceipt(request, "OWNER", respond(routes, 401).fetcher)).toEqual({
      kind: "unauthorized",
    });
  });

  const now = new Date("2026-11-20T16:40:00Z");

  it("sửa phiếu: giá theo ngày phiếu, chỉ lấy lô còn hiệu lực", async () => {
    const cancelled = { ...receipt.lines[0], id: 78, status: "CANCELLED" };
    const { fetcher, asked } = respond({
      ...routes,
      "/receipts/5": { ...receipt, lines: [...receipt.lines, cancelled] },
    });
    const result = await loadEditReceipt(request, { id: 9, role: "WORKSHOP" }, 5, fetcher, now);
    expect(asked).toContain("/prices?date=2026-11-20");
    if (result.kind !== "ok") throw new Error(result.kind);
    expect(result.boot.receipt?.lines).toEqual([
      line({ id: 77, weightKg: "10.00", unitPrice: 45000 }),
    ]);
  });

  it("BR-05: không được sửa thì khoá trang, không nạp thêm gì", async () => {
    const { fetcher, asked } = respond(routes);
    const result = await loadEditReceipt(request, { id: 2, role: "WORKSHOP" }, 5, fetcher, now);
    expect(result).toMatchObject({ kind: "locked", code: "PN-261120-001" });
    expect(asked).toEqual(["/receipts/5"]);
  });

  it("không có phiếu thì 404", async () => {
    expect(
      await loadEditReceipt(request, { id: 9, role: "OWNER" }, 99, respond(routes).fetcher, now),
    ).toEqual({ kind: "not_found" });
  });
});
