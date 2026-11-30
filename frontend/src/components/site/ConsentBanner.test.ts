// Banner cookie (frontend-seo.md 7.2). Hành vi đồng ý và nạp GTM: lib/consent.test.ts.
import { getViteConfig } from "astro/config";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createViteServer } from "vitest/node";

describe("ConsentBanner.astro", () => {
  let server: Awaited<ReturnType<typeof createViteServer>>;
  let html: string;

  beforeAll(async () => {
    const config = await getViteConfig({})({ command: "serve", mode: "test" });
    server = await createViteServer({
      ...config,
      // Tắt websocket: test render khác chạy song song đã giữ cổng HMR mặc định.
      server: { middlewareMode: true, ws: false },
      appType: "custom",
    });
    const container = await AstroContainer.create();
    const mod = await server.ssrLoadModule("/src/components/site/ConsentBanner.astro");
    html = await container.renderToString(mod.default);
  }, 60000);

  afterAll(async () => {
    await server.close();
  });

  it("render sẵn ở trạng thái ẩn, có tên vùng và link chính sách", () => {
    expect(html).toMatch(/<section[^>]*id="consent-banner"[^>]*aria-label="Cookie"[^>]*\shidden/);
    expect(html).toContain('href="/chinh-sach-bao-mat"');
  });

  it("hai nút cùng kiểu, không ưu tiên «Đồng ý»", () => {
    const buttons = [...html.matchAll(/<button type="button" class="([^"]*)"[^>]*>([^<]*)</g)];
    expect(buttons.map((m) => m[2]?.trim())).toEqual(["Đồng ý", "Chỉ cần thiết"]);
    expect(buttons[0]?.[1]).toContain("btn-primary");
    expect(buttons[1]?.[1]).toBe(buttons[0]?.[1]);
  });
});
