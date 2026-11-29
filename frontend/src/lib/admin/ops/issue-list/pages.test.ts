// Dựng bảng, chi tiết, trang in bằng Astro Container API (cùng cách với receipt-list/pages.test.ts).

import { getViteConfig } from "astro/config";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createViteServer } from "vitest/node";
import { parseListFilter } from "./query";
import { CANCEL_PAST_DAY } from "./rows";
import { issue, line, NOW, OWNER, pricedIssue, WORKSHOP } from "./testing";

const DIR = "/src/pages/quan-ly/phieu-xuat";
/** CSP của trang quản lý chặn style nội tuyến. */
const INLINE_STYLE = /<style|\sstyle=/;

let server: Awaited<ReturnType<typeof createViteServer>>;
let container: AstroContainer;

async function render(file: string, props: Record<string, unknown>): Promise<string> {
  const mod = await server.ssrLoadModule(`${DIR}/${file}`);
  return container.renderToString(mod.default, {
    props,
    request: new Request("http://localhost/quan-ly/phieu-xuat"),
  });
}

beforeAll(async () => {
  const config = await getViteConfig({})({ command: "serve", mode: "test" });
  server = await createViteServer({
    ...config,
    // Tắt websocket: test render khác chạy song song đã giữ cổng HMR mặc định.
    server: { middlewareMode: true, ws: false },
    appType: "custom",
  });
  container = await AstroContainer.create();
}, 60000);

afterAll(async () => {
  await server.close();
});

const table = (items: unknown[], user: unknown) =>
  render("_IssueTable.astro", {
    page: { items, total: items.length, page: 1, page_size: 50 },
    filter: parseListFilter(new URLSearchParams()),
    user,
  });

describe("bảng phiếu xuất", () => {
  it("chủ có cột tiền", async () => {
    const html = await table([pricedIssue()], OWNER);
    expect(html).toContain("Tổng tiền");
    expect(html).toContain("59.000.000 đ");
  });

  it("xưởng không có cột tiền, kể cả khi dữ liệu lỡ kèm giá", async () => {
    const html = await table([pricedIssue()], WORKSHOP);
    expect(html).not.toContain("Tổng tiền");
    expect(html).not.toContain("data-money");
    expect(html).not.toContain("59.000.000");
  });

  it("phiếu đã hủy có chữ «Đã hủy», lý do, không có nút In", async () => {
    const html = await table([issue({ status: "CANCELLED", cancel_reason: "Cân nhầm" })], OWNER);
    expect(html).toContain("Đã hủy");
    expect(html).toContain("Cân nhầm");
    expect(html).not.toContain('/in"');
  });

  it("không có phiếu thì nói rõ", async () => {
    expect(await table([], OWNER)).toContain("Không có phiếu xuất nào khớp bộ lọc.");
  });
});

describe("chi tiết phiếu", () => {
  const detail = (data: unknown, user: unknown) =>
    render("_IssueDetail.astro", { issue: data, user, now: NOW });

  it("chủ: có lô của dòng, tiền, tỷ lệ cân, nút hủy", async () => {
    const html = await detail(pricedIssue(), OWNER);
    expect(html).toContain('data-lot="NL-2611-0007"');
    expect(html).toContain("59.000.000 đ");
    expect(html).toContain("(94,4%)");
    expect(html).toContain('data-cancel="5"');
    expect(html).not.toMatch(INLINE_STYLE);
  });

  it("BR-06: xưởng, phiếu hôm qua: không có nút hủy, hiện câu chữ xám, vẫn in được", async () => {
    const html = await detail(issue({ created_at: "2026-11-19T02:00:00Z" }), WORKSHOP);
    expect(html).toContain(CANCEL_PAST_DAY);
    expect(html).not.toContain("data-cancel");
    expect(html).not.toContain("data-money");
    expect(html).toContain("/quan-ly/phieu-xuat/5/in");
  });

  it("phiếu đã hủy: lô đã về kho, không nút", async () => {
    const gone = issue({ status: "CANCELLED", lines: [line({ lots: [] })] });
    const html = await detail(gone, OWNER);
    expect(html).toContain("Lô của dòng này đã về kho.");
    expect(html).not.toContain("data-cancel=");
    expect(html).not.toContain('/in"');
  });
});

describe("trang in", () => {
  const sheet = (data: unknown, print_format = "A5") =>
    render("_IssuePrintSheet.astro", {
      print: { issue: data },
      settings: { print_format, label_size: { width_mm: 40, height_mm: 30 }, fallback: false },
    });

  it("A5 có mã lô, tiền; không in cân lúc mua, tỷ lệ, luồng hàng", async () => {
    const html = await sheet(pricedIssue());
    expect(html).toContain("print-a5");
    expect(html).toContain("NL-2611-0007");
    expect(html).toContain("59.000.000 đ");
    expect(html).not.toMatch(/Cân lúc mua|94,4|1\.250|CHUNG/);
    expect(html).not.toMatch(INLINE_STYLE);
  });

  it("API không trả giá thì phiếu không có cột tiền", async () => {
    const html = await sheet(issue());
    expect(html).not.toContain("data-money");
    expect(html).not.toMatch(/Đơn giá|Thành tiền| đ</);
  });

  it("giấy nhiệt 80 mm theo cài đặt", async () => {
    const html = await sheet(pricedIssue(), "THERMAL_80");
    expect(html).toContain("print-thermal");
    expect(html).toContain("59.000.000 đ");
    expect(html).not.toContain("<table");
  });
});
