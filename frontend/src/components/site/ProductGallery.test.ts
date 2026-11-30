// Ảnh trang chi tiết: ảnh chính và ảnh nhỏ dùng được không cần JS.
import { getViteConfig } from "astro/config";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createViteServer } from "vitest/node";
import { product } from "../../lib/fixtures";
import type { ImageRef } from "../../lib/image";

describe("ProductGallery.astro", () => {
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

  const base = product().images[0] as ImageRef;
  const images = (n: number) =>
    Array.from({ length: n }, (_, i) => ({ ...base, key: `3f/anh${i}`, alt: `Mô tả ${i + 1}` }));

  async function render(list: ImageRef[]) {
    const mod = await server.ssrLoadModule("/src/components/site/ProductGallery.astro");
    return container.renderToString(mod.default, { props: { images: list, sizes: "100vw" } });
  }

  it("nhiều ảnh: link #anh-N khớp id, chỉ ảnh đầu tải ngay, vùng cuộn nhận focus", async () => {
    const html = await render(images(3));
    const ids = [...html.matchAll(/<picture[^>]*\sid="(anh-\d+)"/g)].map((m) => m[1]);
    const hrefs = [...html.matchAll(/href="#(anh-\d+)"/g)].map((m) => m[1]);
    expect(ids).toEqual(["anh-1", "anh-2", "anh-3"]);
    expect(hrefs).toEqual(ids);
    expect(html.match(/loading="eager"/g)).toHaveLength(1);
    expect(html.match(/fetchpriority="high"/g)).toHaveLength(1);
    expect(html).toMatch(/role="region"[^>]*tabindex="0"/);
    expect(html).toContain('aria-label="Xem ảnh 2"');
  });

  it("ảnh nhỏ không lặp lại alt, viền nhấn chỉ ở ảnh đầu", async () => {
    const html = await render(images(2));
    expect(html.match(/Mô tả 1/g)).toHaveLength(1);
    const links = html.match(/<a\s[^>]*href="#anh-\d+"[^>]*>/g) ?? [];
    expect(links).toHaveLength(2);
    expect(links[0]).toContain("border-primary");
    expect(links[1]).not.toContain("border-primary");
  });

  it("một ảnh: không có ảnh nhỏ, không thêm điểm dừng bàn phím", async () => {
    const html = await render(images(1));
    expect(html).toContain('id="anh-1"');
    expect(html).not.toContain("href=");
    expect(html).not.toContain("tabindex");
  });

  it("không có ảnh: khung ảnh chờ 4:5", async () => {
    const html = await render([]);
    expect(html).toMatch(/class="ph aspect-4\/5"/);
    expect(html).toContain('aria-hidden="true"');
    expect(html).not.toContain("<picture");
  });
});
