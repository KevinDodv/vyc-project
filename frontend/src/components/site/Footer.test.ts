// Chân trang (bản thiết kế #2531), dựng bằng Astro Container API.
import { getViteConfig } from "astro/config";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { createViteServer } from "vitest/node";

describe("Footer.astro", () => {
  let server: Awaited<ReturnType<typeof createViteServer>>;
  let container: AstroContainer;
  // Cùng module mà Footer import qua vite server; mỗi ca sửa xong thì trả về như cũ.
  let BUSINESS: { phone: string; email: string; sameAs: string[] };
  let original: { phone: string; email: string };

  beforeAll(async () => {
    const config = await getViteConfig({})({ command: "serve", mode: "test" });
    server = await createViteServer({
      ...config,
      // Tắt websocket: test render khác chạy song song đã giữ cổng HMR mặc định.
      server: { middlewareMode: true, ws: false },
      appType: "custom",
    });
    container = await AstroContainer.create();
    ({ BUSINESS } = await server.ssrLoadModule("/src/lib/business.ts"));
    original = { phone: BUSINESS.phone, email: BUSINESS.email };
  }, 60000);

  afterAll(async () => {
    await server.close();
  });

  afterEach(() => {
    Object.assign(BUSINESS, original);
    BUSINESS.sameAs.length = 0;
  });

  async function render() {
    const mod = await server.ssrLoadModule("/src/components/site/Footer.astro");
    return container.renderToString(mod.default);
  }

  const hrefs = (html: string) => [...html.matchAll(/<a[^>]*href="([^"]*)"/g)].map((m) => m[1]);

  it("dữ liệu còn giữ chỗ: ẩn kênh mua, không tạo link hỏng", async () => {
    BUSINESS.sameAs.push("[LINK-SHOPEE]", "", "https://www.facebook.com/", "https://zalo.me/");
    const html = await render();
    expect(html).not.toContain("Mua ở đâu");
    for (const name of ["Shopee", "TikTok", "Zalo", "Facebook"]) expect(html).not.toContain(name);
    expect(html).not.toMatch(/href="(tel:|mailto:|\[|")/);
    expect(html).toContain(original.phone);
    expect(html).toContain(original.email);
    expect(html).toContain("tỉnh Lào Cai");
  });

  it("có link thật: chỉ hiện kênh đã điền, theo thứ tự cố định", async () => {
    BUSINESS.sameAs.push(
      "https://www.facebook.com/quevanyen",
      "https://zalo.me/0912345678",
      "https://shopee.vn/quevanyen",
    );
    const html = await render();
    expect(html).toContain("Mua ở đâu");
    expect(hrefs(html).filter((h) => h?.startsWith("https://"))).toEqual([
      "https://shopee.vn/quevanyen?utm_source=website",
      "https://zalo.me/0912345678?utm_source=website",
      "https://www.facebook.com/quevanyen?utm_source=website",
    ]);
    expect(html).toContain('data-channel="shopee"');
    expect(html).not.toContain("TikTok");
  });

  it("SĐT, email thật: thành link tel: và mailto:", async () => {
    Object.assign(BUSINESS, { phone: "0912 345 678", email: "lienhe@example.com" });
    expect(hrefs(await render())).toEqual(
      expect.arrayContaining(["tel:0912345678", "mailto:lienhe@example.com"]),
    );
  });

  it("cột sản phẩm và link kiểm tra mã", async () => {
    expect(hrefs(await render())).toEqual(
      expect.arrayContaining([
        "/san-pham",
        "/san-pham?loai=TINH_DAU",
        "/san-pham?loai=TUI_THOM",
        "/san-pham?loai=ONG_QUE",
        "/#qua-tang",
        "/truy-xuat",
      ]),
    );
  });

  it("có link tới đủ 4 trang bắt buộc, gồm /lien-he (frontend-seo.md 7.4)", async () => {
    expect(hrefs(await render())).toEqual(
      expect.arrayContaining([
        "/chinh-sach-bao-mat",
        "/chinh-sach-doi-tra",
        "/chinh-sach-van-chuyen",
        "/lien-he",
      ]),
    );
  });

  it("dòng cuối: năm hiện tại, 3 trang chính sách, không có /dieu-khoan", async () => {
    const html = await render();
    expect(html).toMatch(new RegExp(`©\\s*${new Date().getFullYear()}\\s+Quế Văn Yên`));
    expect(hrefs(html).filter((h) => h?.startsWith("/chinh-sach"))).toEqual([
      "/chinh-sach-bao-mat",
      "/chinh-sach-doi-tra",
      "/chinh-sach-van-chuyen",
      "/chinh-sach-bao-mat#rut-lai-dong-y",
    ]);
    expect(html).not.toContain("/dieu-khoan");
    expect(html).toContain("data-consent-open");
  });
});
