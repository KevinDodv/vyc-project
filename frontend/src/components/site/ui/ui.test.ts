// Khung trang công khai và thành phần chung (đặc tả mục (c)), dựng bằng Astro Container API.
import { getViteConfig } from "astro/config";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createViteServer } from "vitest/node";

describe("SiteLayout và ui/*", () => {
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

  async function render(path: string, props: object, slots?: Record<string, string>) {
    const mod = await server.ssrLoadModule(path);
    return container.renderToString(mod.default, { props: { ...props }, slots });
  }
  const layout = (props: object, slots?: Record<string, string>) =>
    render(
      "/src/layouts/SiteLayout.astro",
      { title: "t", description: "d", path: "/", ...props },
      slots,
    );
  const mainTag = (html: string) => html.match(/<main[^>]*>/)?.[0] ?? "";

  it("mặc định: đầu trang đầy đủ, <main> có khung và nhận focus", async () => {
    const html = await layout({});
    expect(mainTag(html)).toContain('id="main"');
    expect(mainTag(html)).toContain('tabindex="-1"');
    expect(mainTag(html)).toContain("max-w-6xl px-4 py-6");
    expect(html).toContain('aria-label="Menu chính"');
  });

  it("fullBleed bỏ khung của <main>, vẫn giữ id và tabindex", async () => {
    const html = await layout({ fullBleed: true });
    expect(mainTag(html)).not.toMatch(/max-w-6xl|px-4|py-6/);
    expect(mainTag(html)).toContain('id="main"');
    expect(mainTag(html)).toContain('tabindex="-1"');
  });

  it("header compact: không menu, còn link bỏ qua và chân trang, chữ ở slot header-end", async () => {
    const html = await layout({ header: "compact" }, { "header-end": "<span>Mã: ABC</span>" });
    expect(html).not.toContain('aria-label="Menu chính"');
    expect(html.match(/<a[^>]*>/)?.[0]).toContain('href="#main"');
    expect(html.indexOf("Mã: ABC")).toBeGreaterThan(-1);
    expect(html.indexOf("Mã: ABC")).toBeLessThan(html.indexOf("<main"));
    expect(html).toContain("<footer");
  });

  it("PageHero: một h1, đường dẫn đánh dấu trang hiện tại, không có style nhúng", async () => {
    const html = await render("/src/components/site/ui/PageHero.astro", {
      title: "Tiêu đề",
      kicker: "Nhãn",
      crumbs: [
        { name: "Trang chủ", path: "/" },
        { name: "Sản phẩm", path: "/san-pham" },
      ],
    });
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(html).toMatch(/<a href="\/"[^>]*>\s*Trang chủ\s*<\/a>/);
    expect(html).toMatch(/<span aria-current="page"[^>]*>\s*Sản phẩm\s*<\/span>/);
    expect(html).not.toContain('href="/san-pham"');
    expect(html).not.toContain("style=");
  });

  it.each(["qr", "leaf", "hand", "arrow", "check"])(
    "icon %s ẩn với trình đọc màn hình",
    async (name) => {
      const html = await render("/src/components/site/ui/Icon.astro", { name });
      expect(html).toContain('aria-hidden="true"');
      expect(html).toMatch(/<(path|rect|circle)/);
      expect(html).not.toContain("style=");
    },
  );
});
