// Thẻ sản phẩm: nhãn loại hàng, chân thẻ, ảnh chờ, link. Dựng bằng Astro Container API.
import { getViteConfig } from "astro/config";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createViteServer } from "vitest/node";
import { product } from "../../lib/fixtures";
import type { PublicProductOut } from "../../lib/seo";

describe("ProductCard.astro", () => {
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

  async function render(over: Partial<PublicProductOut>) {
    const mod = await server.ssrLoadModule("/src/components/site/ProductCard.astro");
    return container.renderToString(mod.default, { props: { product: product(over) } });
  }

  it("hiện nhãn loại hàng phía trên tên sản phẩm", async () => {
    const html = await render({ goods_type_name: "Tinh dầu" });
    expect(html).toMatch(/<p[^>]*text-primary[^>]*>Tinh dầu<\/p>/);
    expect(html.indexOf(">Tinh dầu</p>")).toBeLessThan(html.indexOf("<h3"));
  });

  it("không dựng phần tử nhãn khi loại hàng là null", async () => {
    const html = await render({ goods_type_name: null });
    expect(html).toContain("<h3");
    // `<picture>` cũng bắt đầu bằng «<p», nên chỉ bắt đúng thẻ p.
    expect(html.slice(0, html.indexOf("<h3"))).not.toMatch(/<p[\s>]/);
  });

  it("chân thẻ: giá bên trái, quy cách trong huy hiệu viên", async () => {
    const html = await render({ retail_price: 120000, spec: "10 ml" });
    expect(html).toMatch(/120\.000/);
    expect(html).toMatch(/<span[^>]*rounded-full[^>]*>10 ml<\/span>/);
    expect(html).not.toContain("Liên hệ");
  });

  it("giá null: «Liên hệ»", async () => {
    const html = await render({ retail_price: null });
    expect(html).toMatch(/<span[^>]*text-muted[^>]*>\s*Liên hệ\s*<\/span>/);
  });

  it("không có ảnh: khung chờ ẩn với trình đọc màn hình, không dựng <img>", async () => {
    const html = await render({ images: [] });
    expect(html).toMatch(/<div[^>]*class="ph aspect-4\/5[^"]*"[^>]*aria-hidden="true"/);
    expect(html).not.toContain("<img");
  });

  it("cả thẻ là một link tới trang chi tiết", async () => {
    const html = await render({ slug: "tinh-dau" });
    expect(html.match(/<a /g)).toHaveLength(1);
    expect(html).toMatch(/<a[^>]*href="\/san-pham\/tinh-dau"[^>]*after:inset-0/);
  });
});
