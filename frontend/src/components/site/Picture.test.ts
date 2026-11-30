// API của Picture được /q và thẻ sản phẩm dùng chung.
import { getViteConfig } from "astro/config";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createViteServer } from "vitest/node";
import { product } from "../../lib/fixtures";

describe("Picture.astro", () => {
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

  async function render(priority?: boolean) {
    const mod = await server.ssrLoadModule("/src/components/site/Picture.astro");
    const image = product().images[0];
    return container.renderToString(mod.default, { props: { image, sizes: "100vw", priority } });
  }

  it("AVIF trước WebP, có kích thước, mặc định lazy", async () => {
    const html = await render();
    expect(html.indexOf('type="image/avif"')).toBeLessThan(html.indexOf('type="image/webp"'));
    expect(html).toContain('width="1440"');
    expect(html).toContain('height="1080"');
    expect(html).toContain('loading="lazy"');
    expect(html).not.toContain("fetchpriority");
  });

  it("priority: eager và fetchpriority cao", async () => {
    const html = await render(true);
    expect(html).toContain('loading="eager"');
    expect(html).toContain('fetchpriority="high"');
  });
});
