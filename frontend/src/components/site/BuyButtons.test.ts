// Khối nút mua của trang chi tiết, dựng bằng Astro Container API.
import { getViteConfig } from "astro/config";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createViteServer } from "vitest/node";
import type { PublicProductOut } from "../../lib/seo";

describe("BuyButtons.astro", () => {
  let server: Awaited<ReturnType<typeof createViteServer>>;
  let container: AstroContainer;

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

  async function render(links: PublicProductOut["buy_links"], phone?: string) {
    const mod = await server.ssrLoadModule("/src/components/site/BuyButtons.astro");
    const props = { links, sku: "TD10", ...(phone === undefined ? {} : { phone }) };
    return container.renderToString(mod.default, { props });
  }
  const anchors = (html: string) => html.match(/<a\s[\s\S]*?<\/a>/g) ?? [];

  const links: PublicProductOut["buy_links"] = [
    { channel: "shopee", url: "https://shopee.vn/a" },
    { channel: "tiktok", url: "https://tiktok.com/b" },
    { channel: "zalo", url: "https://zalo.me/0912345678" },
  ];

  it("nút đầu là chính, còn lại là nút phụ, đủ data cho click_buy", async () => {
    const html = await render(links);
    const [shopee, tiktok, zalo] = anchors(html);
    expect(shopee).toContain("btn-primary");
    expect(shopee).toContain("Mua trên Shopee");
    expect(shopee).toContain('data-channel="shopee"');
    expect(shopee).toContain('data-sku="TD10"');
    expect(shopee).toContain("utm_source=website");
    expect(shopee).toContain('rel="noopener noreferrer"');
    for (const other of [tiktok, zalo]) {
      expect(other).toContain("btn-outline");
      expect(other).not.toContain("btn-primary");
    }
    expect(html).toContain('id="mua"');
  });

  it("số giữ chỗ mặc định: không in dòng gọi điện", async () => {
    const html = await render(links);
    expect(html).not.toContain("tel:");
    expect(html).not.toContain("giữ chỗ");
  });

  it("có số thật: in dòng gọi điện, không tính là click_buy", async () => {
    const html = await render([], "0912 345 678");
    const call = anchors(html);
    expect(call).toHaveLength(1);
    expect(call[0]).toContain('href="tel:0912345678"');
    expect(call[0]).not.toContain("data-channel");
  });

  it("có số thật nhưng không có link mua: không đặt #mua để «Mua ngay» về /san-pham", async () => {
    const html = await render([], "0912 345 678");
    expect(html).toContain("tel:0912345678");
    expect(html).not.toContain('id="mua"');
  });

  it("không có link mua lẫn số thật: không dựng khối", async () => {
    const html = await render([]);
    expect(html).not.toContain('id="mua"');
    expect(anchors(html)).toHaveLength(0);
  });
});
