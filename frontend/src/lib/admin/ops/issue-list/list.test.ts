import { describe, expect, it, vi } from "vitest";
import { loadIssueList, loadIssuePrint } from "./load";
import { listApiQuery, pageHref, parseListFilter } from "./query";
import { CANCEL_OTHERS, CANCEL_PAST_DAY, cancelPermission, toLine, toRow } from "./rows";
import { issue, line, NOW, OWNER, pricedIssue, pricedLine, WORKSHOP } from "./testing";

const filter = (query: string) => parseListFilter(new URLSearchParams(query));

describe("bộ lọc", () => {
  it("mở không tham số thì không chặn ngày, khách", () => {
    expect(filter("")).toEqual({ from: "", to: "", customerId: null, page: 1 });
  });

  it("bỏ giá trị không đọc được", () => {
    expect(filter("from=2026-02-30&to=abc&customer_id=-1&page=0")).toEqual(filter(""));
  });

  it("chỉ hỏi phiếu quế khô; đường dẫn phân trang giữ bộ lọc", () => {
    const parsed = filter("from=2026-11-01&to=2026-11-20&customer_id=7&page=2");
    expect(listApiQuery(parsed)).toEqual({
      kind: "DRY_CINNAMON",
      from: "2026-11-01",
      to: "2026-11-20",
      customer_id: 7,
      page: 2,
      page_size: 50,
    });
    expect(pageHref(parsed, 3)).toBe(
      "/quan-ly/phieu-xuat?from=2026-11-01&to=2026-11-20&customer_id=7&page=3",
    );
    expect(pageHref(filter(""), 1)).toBe("/quan-ly/phieu-xuat");
  });
});

describe("BR-06: quyền hủy phiếu", () => {
  const yesterday = { created_at: "2026-11-19T02:00:00Z" };

  it("BR-06: xưởng, phiếu mình lập trong ngày: hủy không cần lý do", () => {
    expect(cancelPermission(issue(), WORKSHOP, NOW)).toEqual({
      kind: "allowed",
      needsReason: false,
    });
  });

  it("BR-06: xưởng, phiếu hôm qua hoặc của người khác: chỉ có câu chữ", () => {
    expect(cancelPermission(issue(yesterday), WORKSHOP, NOW)).toEqual({
      kind: "blocked",
      message: CANCEL_PAST_DAY,
    });
    expect(cancelPermission(issue({ created_by_id: 9 }), WORKSHOP, NOW)).toEqual({
      kind: "blocked",
      message: CANCEL_OTHERS,
    });
  });

  it("BR-06: ngày lập tính theo giờ Việt Nam", () => {
    // 17:30 UTC ngày 19 đã là 00:30 ngày 20 ở Việt Nam.
    const early = issue({ created_at: "2026-11-19T17:30:00Z" });
    expect(cancelPermission(early, WORKSHOP, NOW).kind).toBe("allowed");
    const late = issue({ created_at: "2026-11-19T16:30:00Z" });
    expect(cancelPermission(late, WORKSHOP, NOW).kind).toBe("blocked");
  });

  it("BR-06: chủ hủy được phiếu ngày trước, phải ghi lý do", () => {
    expect(cancelPermission(issue(yesterday), OWNER, NOW)).toEqual({
      kind: "allowed",
      needsReason: true,
    });
  });

  it("phiếu đã hủy: không còn gì để làm, không in", () => {
    const gone = issue({ status: "CANCELLED", cancel_reason: "Cân nhầm" });
    expect(cancelPermission(gone, OWNER, NOW)).toEqual({ kind: "none" });
    expect(toRow(gone)).toMatchObject({
      cancelled: true,
      cancelReason: "Cân nhầm",
      printHref: null,
    });
  });
});

describe("hiển thị phiếu", () => {
  it("số cân, tiền, kênh theo kiểu Việt Nam", () => {
    expect(toRow(pricedIssue({ total_kg: "1180.50" }))).toMatchObject({
      date: "20/11/2026",
      totalKg: "1.180,5",
      totalAmount: "59.000.000 đ",
      detailHref: "/quan-ly/phieu-xuat/5",
      printHref: "/quan-ly/phieu-xuat/5/in",
    });
    expect(toRow(issue()).channel).not.toBe("EXPORTER");
  });

  it("AC-06: chủ thấy dòng tỷ lệ cân, xưởng không thấy kể cả khi API trả", () => {
    expect(toLine(pricedLine(), OWNER).ratio).toBe(
      "Cân lúc mua 1.250 kg → cân lúc bán 1.180 kg (94,4%)",
    );
    expect(toLine(pricedLine(), WORKSHOP).ratio).toBeNull();
    expect(toLine(line(), WORKSHOP).money).toBeNull();
  });

  it("lô ghi hạng lúc mua khi khác hạng bán, đánh dấu hàng chung", () => {
    expect(toLine(line(), WORKSHOP).lots).toEqual([
      { code: "NL-2611-0007", boughtKg: "1.250", note: "mua là loại 1", general: true },
    ]);
  });
});

type Reply = { status?: number; body?: unknown };

function fakeFetch(routes: (url: URL) => Reply) {
  return vi.fn(async (input: URL | RequestInfo) => {
    const { status = 200, body = {} } = routes(new URL(String(input)));
    return new Response(JSON.stringify(body), { status });
  });
}

const request = new Request("http://site.test/quan-ly/phieu-xuat");

describe("nạp danh sách", () => {
  it("gửi bộ lọc, gom đủ mọi trang khách", async () => {
    const fetcher = fakeFetch((url) => {
      if (url.pathname.endsWith("/issues")) {
        return { body: { items: [], total: 0, page: 1, page_size: 50 } };
      }
      const page = Number(url.searchParams.get("page"));
      const customer = { id: page, name: `Khách ${page}`, phone: page === 1 ? "0901" : null };
      return { body: { items: [customer], total: 2, page, page_size: 200 } };
    });
    const data = await loadIssueList(request, filter("customer_id=7"), fetcher);
    expect(data).toMatchObject({
      kind: "ok",
      customers: [
        { id: 1, label: "Khách 1 (0901)" },
        { id: 2, label: "Khách 2" },
      ],
    });
    const asked = new URL(String(fetcher.mock.calls[0]?.[0]));
    expect(Object.fromEntries(asked.searchParams)).toEqual({
      kind: "DRY_CINNAMON",
      customer_id: "7",
      page: "1",
      page_size: "50",
    });
  });

  it("hết phiên thì unauthorized, lỗi máy chủ thì unavailable", async () => {
    const expired = fakeFetch(() => ({ status: 401 }));
    expect(await loadIssueList(request, filter(""), expired)).toEqual({ kind: "unauthorized" });
    const broken = fakeFetch(() => ({ status: 500 }));
    expect(await loadIssueList(request, filter(""), broken)).toEqual({ kind: "unavailable" });
  });
});

describe("nạp trang in", () => {
  const settings = { print_format: "THERMAL_80", label_size: { width_mm: 50, height_mm: 30 } };

  it("trả dữ liệu in kèm khổ giấy trong cài đặt", async () => {
    const fetcher = fakeFetch((url) =>
      url.pathname.endsWith("/settings") ? { body: settings } : { body: { issue: issue() } },
    );
    expect(await loadIssuePrint(request, 5, fetcher)).toMatchObject({
      kind: "ok",
      print: { issue: { code: "PX-261120-005" } },
      settings: { ...settings, fallback: false },
    });
  });

  it("phiếu đã hủy: API từ chối in, trang nói rõ", async () => {
    const fetcher = fakeFetch((url) => {
      if (url.pathname.endsWith("/print")) return { status: 422 };
      if (url.pathname.endsWith("/settings")) return { body: settings };
      return { body: issue({ status: "CANCELLED" }) };
    });
    expect(await loadIssuePrint(request, 5, fetcher)).toEqual({
      kind: "cancelled",
      code: "PX-261120-005",
    });
  });

  it("không có phiếu thì not_found; lỗi khác thì unavailable", async () => {
    const missing = fakeFetch(() => ({ status: 404 }));
    expect(await loadIssuePrint(request, 5, missing)).toEqual({ kind: "not_found" });
    const broken = fakeFetch(() => ({ status: 500 }));
    expect(await loadIssuePrint(request, 5, broken)).toEqual({ kind: "unavailable" });
  });
});
