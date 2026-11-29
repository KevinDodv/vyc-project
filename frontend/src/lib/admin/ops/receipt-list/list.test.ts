import { describe, expect, it, vi } from "vitest";
import { loadReceiptList, loadReceiptPrint } from "./load";
import { listApiQuery, pageHref, parseListFilter } from "./query";
import { receiptActions, toRow } from "./rows";
import { lot, NOW, OWNER, pricedReceipt, receipt, TODAY, WORKSHOP } from "./testing";

const filter = (query: string) => parseListFilter(new URLSearchParams(query), TODAY);

describe("bộ lọc", () => {
  it("mở không tham số thì xem hôm nay", () => {
    expect(filter("")).toEqual({ from: TODAY, to: TODAY, supplierId: null, page: 1 });
  });

  it("ô ngày để trống thì không chặn ngày", () => {
    expect(filter("from=&to=")).toMatchObject({ from: "", to: "" });
    expect(filter("from=2026-11-01")).toMatchObject({ from: "2026-11-01", to: "" });
  });

  it("bỏ giá trị không đọc được", () => {
    expect(filter("from=2026-02-30&to=abc&supplier_id=-1&page=0")).toEqual({
      from: "",
      to: "",
      supplierId: null,
      page: 1,
    });
  });

  it("tham số API và đường dẫn phân trang giữ bộ lọc", () => {
    const parsed = filter("from=2026-11-01&to=&supplier_id=7&page=2");
    expect(listApiQuery(parsed)).toEqual({
      from: "2026-11-01",
      to: "",
      supplier_id: 7,
      page: 2,
      page_size: 50,
    });
    expect(pageHref(parsed, 3)).toBe(
      "/quan-ly/phieu-nhap?from=2026-11-01&to=&supplier_id=7&page=3",
    );
    expect(filter(pageHref(parsed, 1).split("?")[1] ?? "")).toEqual({ ...parsed, page: 1 });
  });
});

describe("BR-05: nút trên từng phiếu", () => {
  const yesterday = { created_at: "2026-11-19T02:00:00Z", receipt_date: "2026-11-19" };

  it("xưởng, phiếu mình lập trong ngày: sửa, hủy không cần lý do", () => {
    expect(receiptActions(receipt(), WORKSHOP, NOW)).toEqual({
      printHref: "/quan-ly/phieu-nhap/5/in",
      change: { editHref: "/quan-ly/nhap-hang/5/sua", needsReason: false },
      blocked: null,
    });
  });

  it("AC-05: xưởng, phiếu hôm qua: không có nút, hiện đúng câu", () => {
    const actions = receiptActions(receipt(yesterday), WORKSHOP, NOW);
    expect(actions.change).toBeNull();
    expect(actions.blocked).toBe("Chỉ chủ doanh nghiệp được sửa phiếu ngày trước");
    expect(actions.printHref).not.toBeNull();
  });

  it("ngày lập tính theo giờ Việt Nam", () => {
    // 17:30 UTC ngày 19 đã là 00:30 ngày 20 ở Việt Nam.
    const early = receipt({ created_at: "2026-11-19T17:30:00Z" });
    expect(receiptActions(early, WORKSHOP, NOW).change).not.toBeNull();
    const late = receipt({ created_at: "2026-11-19T16:30:00Z" });
    expect(receiptActions(late, WORKSHOP, NOW).change).toBeNull();
  });

  it("xưởng, phiếu người khác lập hôm nay: ghi lý do không được", () => {
    const actions = receiptActions(receipt({ created_by_id: 9 }), WORKSHOP, NOW);
    expect(actions.change).toBeNull();
    expect(actions.blocked).toBe("Bạn chỉ sửa, huỷ được phiếu do mình lập");
  });

  it("chủ: phiếu ngày trước vẫn sửa, hủy được nhưng bắt lý do", () => {
    expect(receiptActions(receipt(yesterday), OWNER, NOW).change?.needsReason).toBe(true);
  });

  it("lô đã bán: chủ cũng không sửa, cột trạng thái ghi lý do", () => {
    const sold = receipt({ lines: [lot({ status: "SOLD" }), lot({ id: 12 })] });
    const row = toRow(sold, OWNER, NOW);
    expect(row.actions.change).toBeNull();
    expect(row.actions.blocked).toBeNull();
    expect(row.lotNote).toBe("có lô đã bán");
    const used = receipt({ lines: [lot({ status: "SOLD" }), lot({ id: 12, status: "USED" })] });
    expect(toRow(used, OWNER, NOW).lotNote).toBe("có lô đã dùng");
  });

  it("dòng đã bỏ khi sửa (lô hủy) không chặn", () => {
    const edited = receipt({ lines: [lot(), lot({ id: 12, status: "CANCELLED" })] });
    expect(toRow(edited, WORKSHOP, NOW)).toMatchObject({ lotNote: null });
    expect(receiptActions(edited, WORKSHOP, NOW).change).not.toBeNull();
  });

  it("phiếu đã hủy: không nút nào, không in", () => {
    const gone = receipt({
      status: "CANCELLED",
      cancel_reason: "Cân nhầm",
      lines: [lot({ status: "CANCELLED" })],
    });
    expect(toRow(gone, OWNER, NOW)).toMatchObject({
      cancelled: true,
      cancelReason: "Cân nhầm",
      actions: { printHref: null, change: null, blocked: null },
    });
  });

  it("số cân, tiền theo kiểu Việt Nam", () => {
    const row = toRow(pricedReceipt({ total_kg: "1180.50" }), OWNER, NOW);
    expect(row).toMatchObject({
      date: "20/11/2026",
      totalKg: "1.180,5",
      totalAmount: "5.422.500 đ",
    });
  });
});

type Reply = { status?: number; body?: unknown };

function fakeFetch(routes: (url: URL) => Reply) {
  return vi.fn(async (input: URL | RequestInfo) => {
    const { status = 200, body = {} } = routes(new URL(String(input)));
    return new Response(JSON.stringify(body), { status });
  });
}

const request = new Request("http://site.test/quan-ly/phieu-nhap");
const supplier = (id: number) => ({ id, name: `Người bán ${id}`, area_name: "Thôn Một" });

describe("nạp danh sách", () => {
  it("gửi bộ lọc, gom đủ mọi trang người bán", async () => {
    const fetcher = fakeFetch((url) => {
      if (url.pathname.endsWith("/receipts")) {
        return { body: { items: [], total: 0, page: 1, page_size: 50 } };
      }
      const page = Number(url.searchParams.get("page"));
      return { body: { items: [supplier(page)], total: 201, page, page_size: 200 } };
    });
    const data = await loadReceiptList(request, filter("supplier_id=7"), fetcher);
    expect(data).toMatchObject({
      kind: "ok",
      suppliers: [
        { id: 1, label: "Người bán 1 (Thôn Một)" },
        { id: 2, label: "Người bán 2 (Thôn Một)" },
      ],
    });
    const asked = new URL(String(fetcher.mock.calls[0]?.[0]));
    expect(Object.fromEntries(asked.searchParams)).toEqual({
      from: TODAY,
      to: TODAY,
      supplier_id: "7",
      page: "1",
      page_size: "50",
    });
  });

  it("hết phiên thì unauthorized, lỗi máy chủ thì unavailable", async () => {
    const expired = fakeFetch(() => ({ status: 401 }));
    expect(await loadReceiptList(request, filter(""), expired)).toEqual({ kind: "unauthorized" });
    const broken = fakeFetch(() => ({ status: 500 }));
    expect(await loadReceiptList(request, filter(""), broken)).toEqual({ kind: "unavailable" });
  });
});

describe("nạp trang in", () => {
  const settings = { print_format: "THERMAL_80", label_size: { width_mm: 50, height_mm: 30 } };

  it("trả dữ liệu in kèm khổ giấy trong cài đặt", async () => {
    const fetcher = fakeFetch((url) =>
      url.pathname.endsWith("/settings")
        ? { body: settings }
        : { body: { receipt: receipt(), labels: [] } },
    );
    expect(await loadReceiptPrint(request, 5, fetcher)).toMatchObject({
      kind: "ok",
      settings: { ...settings, fallback: false },
    });
  });

  it("phiếu đã hủy: API từ chối in, trang nói rõ", async () => {
    const fetcher = fakeFetch((url) => {
      if (url.pathname.endsWith("/print")) return { status: 422 };
      if (url.pathname.endsWith("/settings")) return { body: settings };
      return { body: receipt({ status: "CANCELLED" }) };
    });
    expect(await loadReceiptPrint(request, 5, fetcher)).toEqual({
      kind: "cancelled",
      code: "PN-261120-005",
    });
  });

  it("không có phiếu thì not_found; lỗi khác thì unavailable", async () => {
    const missing = fakeFetch(() => ({ status: 404 }));
    expect(await loadReceiptPrint(request, 5, missing)).toEqual({ kind: "not_found" });
    const broken = fakeFetch(() => ({ status: 500 }));
    expect(await loadReceiptPrint(request, 5, broken)).toEqual({ kind: "unavailable" });
  });
});
