// Trang chủ: ẩn/hiện link câu chuyện và khối kênh mua (dựng bằng Astro Container API).

import { getViteConfig } from "astro/config";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createViteServer } from "vitest/node";
import { publishedStoryLinks, salesChannels } from "./home";

const page = (slug: string) => ({ slug, title: slug, updated_at: "2026-11-20T02:00:00Z" });

describe("publishedStoryLinks", () => {
  it("chỉ link tới trang đã đăng, theo thứ tự cố định", () => {
    const pages = [page("vung-que-van-yen"), page("lien-he"), page("cau-chuyen")];
    expect(publishedStoryLinks(pages).map((l) => l.href)).toEqual([
      "/cau-chuyen",
      "/vung-que-van-yen",
    ]);
  });

  it("mới đăng một trang thì chỉ một link", () => {
    expect(publishedStoryLinks([page("vung-que-van-yen")]).map((l) => l.href)).toEqual([
      "/vung-que-van-yen",
    ]);
  });

  it("chưa đăng trang nào thì không link", () => {
    expect(publishedStoryLinks([])).toEqual([]);
    expect(publishedStoryLinks([page("lien-he")])).toEqual([]);
  });
});

describe("salesChannels", () => {
  it("chưa có URL thì không kênh nào", () => {
    expect(salesChannels([])).toEqual([]);
  });

  it.each([
    "[link Shopee giữ chỗ]",
    "",
    "javascript:alert(1)",
    "//shopee.vn/quevanyen",
    "https://shopee.vn/",
    "https://zalo.me",
    "https://facebook.com/quevanyen",
    "https://shopee.vn.example.com/quevanyen",
    "https://khongphaishopee.vn/quevanyen",
  ])("không coi %j là kênh mua", (url) => {
    expect(salesChannels([url])).toEqual([]);
  });

  it("nhận ba kênh, gắn utm_source, thứ tự Shopee, TikTok Shop, Zalo", () => {
    const channels = salesChannels([
      "https://zalo.me/0900000000",
      "https://www.tiktok.com/@quevanyen",
      "https://shopee.vn/quevanyen",
    ]);
    expect(channels.map((c) => [c.channel, c.label, c.href])).toEqual([
      ["shopee", "Shopee", "https://shopee.vn/quevanyen?utm_source=website"],
      ["tiktok", "TikTok Shop", "https://www.tiktok.com/@quevanyen?utm_source=website"],
      ["zalo", "Zalo", "https://zalo.me/0900000000?utm_source=website"],
    ]);
  });

  it("mỗi kênh một link, lấy link đầu", () => {
    const channels = salesChannels(["https://shopee.vn/mot", "https://shopee.vn/hai"]);
    expect(channels.map((c) => c.href)).toEqual(["https://shopee.vn/mot?utm_source=website"]);
  });
});

describe("render trang chủ", () => {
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

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  async function render(pages: () => Response, products = () => Response.json([])) {
    const fetchMock = vi.fn(async (request: Request) =>
      new URL(request.url).pathname === "/api/public/pages" ? pages() : products(),
    );
    vi.stubGlobal("fetch", fetchMock);
    const mod = await server.ssrLoadModule("/src/pages/index.astro");
    const response = await container.renderToResponse(mod.default, {
      request: new Request("http://localhost/"),
      routeType: "page",
      partial: false,
    });
    const html = await response.text();
    // Chỉ xét phần <main>: Header và Footer luôn có link tới trang tĩnh.
    const main = html.slice(html.indexOf("<main"), html.indexOf("</main>"));
    return { response, main };
  }

  const broken = () => new Response("lỗi", { status: 500 });
  const bothPages = () => Response.json([page("cau-chuyen"), page("vung-que-van-yen")]);

  it("trang đã đăng: câu chuyện, hai link, cache public; chưa có kênh mua thì ẩn khối", async () => {
    const { response, main } = await render(bothPages);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("public");
    expect(main).toContain("Câu chuyện quế Văn Yên");
    expect(main).toContain('href="/cau-chuyen"');
    expect(main).toContain('href="/vung-que-van-yen"');
    expect(main).toContain("Sản phẩm nổi bật");
    expect(main).not.toContain("Kênh mua");
  });

  it("chưa đăng trang nào: vẫn có câu chuyện, không link", async () => {
    const { response, main } = await render(() => Response.json([]));
    expect(response.status).toBe(200);
    expect(main).toContain("Câu chuyện quế Văn Yên");
    expect(main).not.toContain('href="/cau-chuyen"');
    expect(main).not.toContain('href="/vung-que-van-yen"');
  });

  it("API trang tĩnh lỗi: vẫn 200, ẩn link, không cho cache", async () => {
    const { response, main } = await render(broken);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(main).toContain("Sản phẩm đang được cập nhật.");
    expect(main).not.toContain('href="/cau-chuyen"');
  });

  it("API sản phẩm lỗi, không có gì để hiện: 503 như cũ", async () => {
    const { response, main } = await render(bothPages, broken);
    expect(response.status).toBe(503);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("retry-after")).toBe("30");
    expect(main).toContain("Tạm thời chưa xem được trang này");
    expect(main).not.toContain("Câu chuyện quế Văn Yên");
  });

  it("có URL thật trong BUSINESS.sameAs: hiện khối kênh mua đúng link", async () => {
    // Cùng một module mà trang đang import qua vite server; trả mảng về rỗng sau khi thử.
    const { BUSINESS } = await server.ssrLoadModule("/src/lib/business.ts");
    BUSINESS.sameAs.push("https://shopee.vn/quevanyen");
    try {
      const { main } = await render(bothPages);
      expect(main).toContain("Kênh mua");
      expect(main).toContain('href="https://shopee.vn/quevanyen?utm_source=website"');
      expect(main).toContain('data-channel="shopee"');
      expect(main).toContain('rel="noopener noreferrer"');
      expect(main).toContain("Mua tại");
      expect(main).not.toContain("TikTok");
    } finally {
      BUSINESS.sameAs.length = 0;
    }
  });
});
