import { describe, expect, it, vi } from "vitest";
import { loadInventory } from "./load";
import {
  cellHref,
  isStockEmpty,
  lotListTitle,
  parseSelection,
  type Stock,
  type StockCell,
  type StockRow,
} from "./model";

const EMPTY: StockCell = { lot_count: 0, weight_kg: "0.00", oldest_receipt_date: null };
const FULL: StockCell = { lot_count: 2, weight_kg: "75.00", oldest_receipt_date: "2026-11-20" };

function row(gradeId: number, controlled = FULL, general = EMPTY): StockRow {
  return {
    material_id: 1,
    material_name: "Vỏ quế",
    grade_id: gradeId,
    grade_name: `Loại ${gradeId}`,
    lot_count: controlled.lot_count + general.lot_count,
    weight_kg: controlled.weight_kg,
    oldest_receipt_date: controlled.oldest_receipt_date,
    controlled,
    general,
  };
}

const STOCK: Stock = { rows: [row(2)], reserved: { lot_count: 0, weight_kg: "0.00" } };

function lot(code: string, supplierId: number, plotId: number | null) {
  return {
    code,
    receipt_date: "2026-11-20",
    supplier_id: supplierId,
    supplier_name: `Người bán ${supplierId}`,
    plot_id: plotId,
    weight_kg: "37.50",
  };
}

const request = new Request("http://localhost/quan-ly/ton-kho", {
  headers: { cookie: "sessionid=abc" },
});

/** API giả: khoá là đường dẫn sau /api/v1, số là mã lỗi. */
function fakeApi(routes: Record<string, unknown>) {
  return vi.fn(async (input: URL | RequestInfo, _init?: RequestInit) => {
    const path = new URL(String(input)).pathname.replace("/api/v1", "");
    const body = routes[path] ?? 500;
    return typeof body === "number" ? new Response("{}", { status: body }) : Response.json(body);
  });
}

describe("model", () => {
  it("chỉ nhận ô chọn hợp lệ", () => {
    const parse = (query: string) => parseSelection(new URLSearchParams(query));
    expect(parse("hang=2&luong=GENERAL")).toEqual({ gradeId: 2, stream: "GENERAL" });
    for (const bad of [
      "",
      "hang=2",
      "luong=GENERAL",
      "hang=0&luong=GENERAL",
      "hang=2.5&luong=GENERAL",
    ]) {
      expect(parse(bad)).toBeNull();
    }
    expect(parse("hang=2&luong=general")).toBeNull();
  });

  it("link của ô đọc ngược lại đúng ô đó", () => {
    const selection = { gradeId: 7, stream: "CONTROLLED" } as const;
    const url = new URL(cellHref(selection), "http://x/quan-ly/ton-kho");
    expect(parseSelection(url.searchParams)).toEqual(selection);
    expect(url.hash).toBe("#danh-sach-lo");
  });

  it("kho rỗng khi không dòng nào còn lô", () => {
    expect(isStockEmpty({ ...STOCK, rows: [row(1, EMPTY)] })).toBe(true);
    expect(isStockEmpty({ ...STOCK, rows: [] })).toBe(true);
    expect(isStockEmpty({ ...STOCK, rows: [row(1, EMPTY, FULL)] })).toBe(false);
  });

  it("tiêu đề danh sách lô", () => {
    expect(lotListTitle(row(1), "CONTROLLED")).toBe("Vỏ quế Loại 1 — vùng kiểm soát");
  });
});

describe("loadInventory", () => {
  const selection = { gradeId: 2, stream: "CONTROLLED" } as const;

  it("không chọn ô: chỉ gọi bảng tồn, chuyển cookie phiên", async () => {
    const api = fakeApi({ "/inventory/materials": STOCK });
    const result = await loadInventory(request, null, api);
    expect(result).toEqual({ kind: "ok", data: { stock: STOCK, selected: null } });
    expect(api).toHaveBeenCalledTimes(1);
    expect(api.mock.calls[0]?.[1]?.headers).toMatchObject({ Cookie: "sessionid=abc" });
  });

  it.each([
    [401, "unauthorized"],
    [403, "unavailable"],
    [500, "unavailable"],
  ])("bảng tồn trả %i → %s", async (status, kind) => {
    const result = await loadInventory(request, null, fakeApi({ "/inventory/materials": status }));
    expect(result.kind).toBe(kind);
  });

  it("lỗi mạng → unavailable", async () => {
    const api = vi.fn(async () => Promise.reject(new Error("ECONNREFUSED")));
    expect((await loadInventory(request, null, api)).kind).toBe("unavailable");
  });

  it("chọn ô: lọc lô IN_STOCK theo hạng và luồng, ghép mã đồi, mỗi người bán gọi một lần", async () => {
    const api = fakeApi({
      "/inventory/materials": STOCK,
      "/material-lots": [lot("NL-1", 5, 11), lot("NL-2", 5, 12), lot("NL-3", 6, null)],
      "/suppliers/5/plots": [
        { id: 11, code: "D-01" },
        { id: 12, code: "D-02" },
      ],
    });
    const result = await loadInventory(request, selection, api);
    if (result.kind !== "ok") throw new Error(result.kind);
    expect(result.data.selected?.lots?.map((l) => [l.code, l.plotCode])).toEqual([
      ["NL-1", "D-01"],
      ["NL-2", "D-02"],
      ["NL-3", ""],
    ]);
    const urls = api.mock.calls.map(([input]) => new URL(String(input)));
    expect(urls).toHaveLength(3);
    expect(Object.fromEntries(urls[1]?.searchParams ?? [])).toEqual({
      status: "IN_STOCK",
      grade_id: "2",
      stream: "CONTROLLED",
    });
  });

  it("ô trống hoặc hạng không có trong bảng: không gọi danh sách lô", async () => {
    const api = fakeApi({ "/inventory/materials": STOCK });
    const empty = await loadInventory(request, { gradeId: 2, stream: "GENERAL" }, api);
    expect(empty.kind === "ok" && empty.data.selected?.lots).toEqual([]);
    const unknown = await loadInventory(request, { gradeId: 99, stream: "GENERAL" }, api);
    expect(unknown.kind === "ok" && unknown.data.selected).toBeNull();
    expect(api).toHaveBeenCalledTimes(2);
  });

  it("lỗi danh sách lô: vẫn giữ bảng tồn", async () => {
    const api = fakeApi({ "/inventory/materials": STOCK, "/material-lots": 500 });
    const result = await loadInventory(request, selection, api);
    expect(result.kind === "ok" && result.data.selected?.lots).toBeNull();
  });

  it("lỗi mã đồi: vẫn hiện lô, mã đồi là null", async () => {
    const api = fakeApi({
      "/inventory/materials": STOCK,
      "/material-lots": [lot("NL-1", 5, 11)],
    });
    const result = await loadInventory(request, selection, api);
    expect(result.kind === "ok" && result.data.selected?.lots?.[0]?.plotCode).toBeNull();
  });

  it.each(["/material-lots", "/suppliers/5/plots"])(
    "phiên hết hạn ở %s → unauthorized",
    async (path) => {
      const api = fakeApi({
        "/inventory/materials": STOCK,
        "/material-lots": [lot("NL-1", 5, 11)],
        [path]: 401,
      });
      expect((await loadInventory(request, selection, api)).kind).toBe("unauthorized");
    },
  );
});
