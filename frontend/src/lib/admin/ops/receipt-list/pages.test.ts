// Dựng bảng, trang in bằng Astro Container API (cùng cách với components/admin/ops/render.test.ts).

import { getViteConfig } from "astro/config";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createViteServer } from "vitest/node";
import { parseListFilter } from "./query";
import { lot, NOW, OWNER, pricedReceipt, receipt, TODAY, WORKSHOP } from "./testing";

const DIR = "/src/pages/quan-ly/phieu-nhap";
/** CSP của trang quản lý chặn style nội tuyến. */
const INLINE_STYLE = /<style|\sstyle=/;

let server: Awaited<ReturnType<typeof createViteServer>>;
let container: AstroContainer;

async function render(file: string, props: Record<string, unknown>): Promise<string> {
  const mod = await server.ssrLoadModule(`${DIR}/${file}`);
  return container.renderToString(mod.default, {
    props,
    request: new Request("http://localhost/quan-ly/phieu-nhap"),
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
  render("_ReceiptTable.astro", {
    page: { items, total: items.length, page: 1, page_size: 50 },
    filter: parseListFilter(new URLSearchParams(), TODAY),
    user,
    now: NOW,
  });

describe("bảng phiếu nhập", () => {
  it("chủ có cột tiền", async () => {
    const html = await table([pricedReceipt()], OWNER);
    expect(html).toContain("Tổng tiền");
    expect(html).toContain("5.422.500 đ");
  });

  it("xưởng không có cột tiền, kể cả khi dữ liệu lỡ kèm giá", async () => {
    const html = await table([pricedReceipt()], WORKSHOP);
    expect(html).not.toContain("Tổng tiền");
    expect(html).not.toContain("data-money");
    expect(html).not.toContain("5.422.500");
  });

  it("phiếu ngày trước: xưởng chỉ có nút In và câu chữ xám", async () => {
    const old = receipt({ created_at: "2026-11-19T02:00:00Z" });
    const html = await table([old], WORKSHOP);
    expect(html).toContain("Chỉ chủ doanh nghiệp được sửa phiếu ngày trước");
    expect(html).toContain("/quan-ly/phieu-nhap/5/in");
    expect(html).not.toContain("data-cancel");
    expect(html).not.toContain("/sua");
  });

  it("dòng đã hủy có chữ «Đã hủy» và lý do, không nút", async () => {
    const gone = receipt({ status: "CANCELLED", cancel_reason: "Cân nhầm" });
    const html = await table([gone], OWNER);
    expect(html).toContain("Đã hủy");
    expect(html).toContain("Cân nhầm");
    expect(html).not.toMatch(/data-cancel|\/sua|\/in"/);
  });

  it("không có phiếu thì nói rõ", async () => {
    expect(await table([], OWNER)).toContain("Không có phiếu nhập nào khớp bộ lọc.");
  });
});

describe("trang in", () => {
  const labels = [lot(), lot({ id: 12, code: "NL-2611-0008", stream: "GENERAL" })].map((l) => ({
    code: l.code,
    material_name: l.material_name,
    grade_name: l.grade_name,
    weight_kg: l.weight_kg,
    receipt_date: TODAY,
    supplier_name: "Thương lái Bình",
    stream: l.stream,
  }));
  const settings = {
    print_format: "A5",
    label_size: { width_mm: 40, height_mm: 30 },
    fallback: false,
  };
  const sheet = (view: string, data: unknown = pricedReceipt(), over = {}) =>
    render("_ReceiptPrintSheet.astro", {
      print: { receipt: data, labels },
      settings: { ...settings, ...over },
      view,
      path: "/quan-ly/phieu-nhap/5/in",
    });
  const count = (html: string) => [...html.matchAll(/data-lot-label=/g)].length;

  it("mặc định in phiếu A5 có tiền, kèm xem trước đủ tem không in", async () => {
    const html = await sheet("receipt");
    expect(html).toContain("print-a5");
    expect(html).toContain("45.000 đ");
    expect(html).toContain("5.422.500 đ");
    expect(html).toMatch(/<section class="no-print[^"]*"[^>]*data-label-preview/);
    expect(count(html)).toBe(2);
    expect(html).toContain('href="/quan-ly/phieu-nhap/5/in?loai=tem"');
    expect(html).not.toMatch(INLINE_STYLE);
  });

  it("API không trả giá thì phiếu không có cột tiền", async () => {
    const html = await sheet("receipt", receipt());
    expect(html).not.toContain("data-money");
    expect(html).not.toMatch(/Đơn giá|Thành tiền| đ</);
  });

  it("giấy nhiệt 80 mm theo cài đặt", async () => {
    const html = await sheet("receipt", pricedReceipt(), { print_format: "THERMAL_80" });
    expect(html).toContain("print-thermal");
    expect(html).toContain("5.422.500 đ");
    expect(html).not.toContain("<table");
  });

  it("AC-03: trang tem mỗi dòng một tem, lô GENERAL có «CHUNG», không có phiếu, giá", async () => {
    const html = await sheet("labels");
    expect(html).toContain("print-labels");
    expect(html).toContain('data-label-width="40"');
    expect(count(html)).toBe(2);
    expect([...html.matchAll(/>CHUNG</g)]).toHaveLength(1);
    expect(html).not.toContain("data-receipt-slip");
    expect(html).not.toContain("45.000");
    expect(html).not.toMatch(INLINE_STYLE);
  });
});
