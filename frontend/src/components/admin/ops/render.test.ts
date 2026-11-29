// Render component bằng Astro Container API (cùng cách với components/admin/catalog/render.test.ts).

import { getViteConfig } from "astro/config";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createViteServer } from "vitest/node";
import { pageRule } from "./page-rule";

let server: Awaited<ReturnType<typeof createViteServer>>;
let container: AstroContainer;

type Props = Record<string, unknown>;

async function render(
  path: string,
  options: { props?: Props; slots?: Record<string, string>; locals?: Props } = {},
): Promise<string> {
  const mod = await server.ssrLoadModule(path);
  return container.renderToString(mod.default, {
    props: options.props,
    slots: options.slots,
    locals: options.locals,
    request: new Request("http://localhost/quan-ly"),
  });
}

const LABEL = "/src/components/admin/ops/LotLabel.astro";
const SHELL = "/src/components/admin/ops/PrintShell.astro";
const QR = "/src/components/admin/ops/QrSvg.astro";
const HOME = "/src/pages/quan-ly/index.astro";

const LOT = {
  code: "NL-2611-0007",
  material_name: "Vỏ quế",
  grade_name: "Loại 1",
  weight_kg: "1180.50",
  receipt_date: "2026-11-20",
  supplier_name: "Gia đình (đồi nhà)",
  stream: "CONTROLLED",
};

/** CSP của trang quản lý chặn style nội tuyến. */
const INLINE_STYLE = /<style|\sstyle=/;

beforeAll(async () => {
  const config = await getViteConfig({})({ command: "serve", mode: "test" });
  server = await createViteServer({
    ...config,
    server: { middlewareMode: true },
    appType: "custom",
  });
  container = await AstroContainer.create();
}, 60000);

afterAll(async () => {
  await server.close();
});

describe("QrSvg", () => {
  it("SVG chứa mã, kích thước theo prop", async () => {
    const html = await render(QR, { props: { value: "NL-2611-0007", size: "25mm" } });
    expect(html).toContain('data-qr="NL-2611-0007"');
    expect(html).toContain('width="25mm"');
    expect(html).toContain('viewBox="0 0 25 25"');
    expect(html).toMatch(/<path d="M2 2h7/);
  });
});

describe("LotLabel", () => {
  it("đủ QR, mã lô, nguyên liệu, loại, kg, ngày, người bán; khổ mặc định 40 × 30 mm", async () => {
    const html = await render(LABEL, { props: { label: LOT } });
    expect(html).toContain('width="40mm"');
    expect(html).toContain('height="30mm"');
    expect(html).toContain('data-qr="NL-2611-0007"');
    for (const text of [
      ">NL-2611-0007<",
      ">Vỏ quế<",
      ">Loại 1<",
      ">1.180,5 kg<",
      ">20/11/2026<",
      ">Gia đình (đồi<",
      ">nhà)<",
    ]) {
      expect(html).toContain(text);
    }
    expect(html).not.toContain("CHUNG");
    expect(html).not.toContain('role="alert"');
    expect(html).not.toMatch(INLINE_STYLE);
  });

  it("tên người bán dài: giữ dòng đầu và tên riêng ở cuối", async () => {
    const supplier_name = "Thương lái Nguyễn Thị Bình";
    const html = await render(LABEL, { props: { label: { ...LOT, supplier_name } } });
    expect(html).toContain(">Thương lái<");
    expect(html).toContain(">…Thị Bình<");
    expect(html).not.toContain("Nguyễn Thị…");
  });

  it("tên người bán là một từ rất dài: vẫn in đủ hai dòng", async () => {
    const supplier_name = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
    const html = await render(LABEL, { props: { label: { ...LOT, supplier_name } } });
    expect(html).toContain(">ABCDEFGHIJKLM<");
    expect(html).toContain(">NOPQRSTUVWXY…<");
  });

  it("AC-03: lô GENERAL có dải «CHUNG» đậm", async () => {
    const html = await render(LABEL, { props: { label: { ...LOT, stream: "GENERAL" } } });
    expect(html).toContain("data-general");
    expect(html).toMatch(/font-weight="900"[^>]*>CHUNG</);
  });

  it("không in giá kể cả khi dữ liệu thừa trường giá", async () => {
    const label = { ...LOT, unit_price: 45000, amount: 5422500 };
    const html = await render(LABEL, { props: { label } });
    expect(html).not.toMatch(/45\.?000|5\.?422\.?500| đ</);
  });

  it("khổ tem theo cài đặt; nhỏ quá thì cảnh báo trên màn, không in cảnh báo", async () => {
    const big = await render(LABEL, {
      props: { label: LOT, size: { width_mm: 50, height_mm: 40 } },
    });
    expect(big).toContain('width="50mm"');
    expect(big).toContain('height="40mm"');
    const small = await render(LABEL, {
      props: { label: LOT, size: { width_mm: 30, height_mm: 20 } },
    });
    expect(small).toContain('role="alert"');
    expect(small).toContain("no-print");
  });
});

describe("PrintShell", () => {
  it("tem: mang khổ tem cho script đặt @page, có nút In, không style nội tuyến", async () => {
    const html = await render(SHELL, {
      props: { title: "Tem lô", paper: "LABEL", labelSize: { width_mm: 50, height_mm: 30 } },
      slots: { default: "<p>noi-dung</p>" },
    });
    expect(html).toContain('data-label-width="50"');
    expect(html).toContain('data-label-height="30"');
    expect(html).toContain("print-labels");
    expect(html).toContain("data-print");
    expect(html).toContain("noi-dung");
    expect(html).toContain('href="/quan-ly"');
  });

  it("A5 và nhiệt 80 mm chọn lớp khổ giấy, không mang khổ tem", async () => {
    const a5 = await render(SHELL, { props: { title: "Phiếu", paper: "A5" } });
    expect(a5).toContain("print-a5");
    expect(a5).not.toContain("data-label-width");
    const thermal = await render(SHELL, { props: { title: "Phiếu", paper: "THERMAL_80" } });
    expect(thermal).toContain("print-thermal");
  });

  it("pageRule", () => {
    expect(pageRule({ paper: "LABEL", labelWidth: "50", labelHeight: "30" })).toBe(
      "@page { size: 50mm 30mm; margin: 0; }",
    );
    expect(pageRule({ paper: "THERMAL_80" })).toBe("@page { margin: 0; }");
    expect(pageRule({ paper: "A5" })).toBeNull();
    expect(pageRule({ paper: "LABEL", labelWidth: "x", labelHeight: "30" })).toBeNull();
  });
});

describe("trang chủ /quan-ly", () => {
  const user = (role: string) => ({
    user: { id: 1, username: "u", full_name: "Người dùng", role },
  });

  it("WORKSHOP: đúng 3 nút lớn, không có nút GĐ2", async () => {
    const html = await render(HOME, { locals: user("WORKSHOP") });
    const tiles = html.split("data-workshop-tiles")[1]?.split("</ul>")[0] ?? "";
    expect([...tiles.matchAll(/href="([^"]+)"/g)].map((m) => m[1])).toEqual([
      "/quan-ly/nhap-hang",
      "/quan-ly/xuat-hang",
      "/quan-ly/ton-kho",
    ]);
    expect(html).not.toMatch(/Sản xuất|Gán tem|Mẫu lưu/);
    expect(html).not.toContain("data-ops-links");
  });

  it("OWNER: giữ lối vào sản phẩm và thêm lối vào các màn mới", async () => {
    // Huy hiệu gọi API: không có backend trong test thì không hiện (đã test ở home/).
    const html = await render(HOME, { locals: user("OWNER") });
    for (const slug of [
      "san-pham",
      "nhap-hang",
      "phieu-nhap",
      "xuat-hang",
      "phieu-xuat",
      "ton-kho",
      "kiem-ke",
    ]) {
      expect(html).toContain(`href="/quan-ly/${slug}"`);
    }
    expect(html).not.toContain("data-workshop-tiles");
  });
});
