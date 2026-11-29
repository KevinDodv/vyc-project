// Trang tĩnh /<slug>: lọc slug, link Header/Footer và các nhánh trả lời (dựng bằng Astro Container API).

import { getViteConfig } from "astro/config";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createViteServer } from "vitest/node";
import { FOOTER_ABOUT_LINKS, FOOTER_POLICY_LINKS, HEADER_LINKS, isPageSlug } from "./pages";

describe("isPageSlug", () => {
  it.each(["cau-chuyen", "lien-he", "chinh-sach-bao-mat", "a1"])("nhận %j", (slug) => {
    expect(isPageSlug(slug)).toBe(true);
  });

  it.each(["", ".", "..", "a/b", "a\u0000b", "Cau-Chuyen", "wp-login.php", "-a", "a--b", "quế"])(
    "loại %j",
    (slug) => {
      expect(isPageSlug(slug)).toBe(false);
    },
  );

  it("tối đa 120 ký tự như API", () => {
    expect(isPageSlug("a".repeat(120))).toBe(true);
    expect(isPageSlug("a".repeat(121))).toBe(false);
  });
});

describe("link Header và Footer", () => {
  const hrefs = (links: readonly { href: string }[]) => links.map((l) => l.href);

  it("Header có Câu chuyện, Sản phẩm, Liên hệ", () => {
    expect(hrefs(HEADER_LINKS)).toEqual(
      expect.arrayContaining(["/cau-chuyen", "/san-pham", "/lien-he"]),
    );
  });

  it("Footer có 3 trang giới thiệu và 3 trang chính sách, không lặp", () => {
    expect(hrefs(FOOTER_ABOUT_LINKS)).toEqual(["/cau-chuyen", "/vung-que-van-yen", "/lien-he"]);
    expect(hrefs(FOOTER_POLICY_LINKS)).toEqual([
      "/chinh-sach-bao-mat",
      "/chinh-sach-doi-tra",
      "/chinh-sach-van-chuyen",
    ]);
  });
});

describe("trang [slug].astro", () => {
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
    // Đích của Astro.rewrite("/404"): container chỉ biết route được khai ở đây.
    const notFound = await server.ssrLoadModule("/src/pages/404.astro");
    container.insertPageRoute("/404", notFound.default);
  }, 60000);

  afterAll(async () => {
    await server.close();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  async function render(slug: string, respond: () => Response) {
    const fetchMock = vi.fn(async (_request: Request) => respond());
    vi.stubGlobal("fetch", fetchMock);
    const mod = await server.ssrLoadModule("/src/pages/[slug].astro");
    const response = await container.renderToResponse(mod.default, {
      params: { slug },
      request: new Request(`http://localhost/${slug}`),
      routeType: "page",
      partial: false,
    });
    return { response, html: await response.text(), fetchMock };
  }

  const PAGE = {
    slug: "cau-chuyen",
    title: "Câu chuyện của chúng tôi",
    seo_title: null,
    seo_description: "Gia đình làm quế ở Văn Yên.",
    body_html: "<h2>Từ đồi quế</h2><p>Nội dung trang.</p>",
    og_image_url: null,
    updated_at: "2026-11-20T02:00:00Z",
  };

  it("có trang: h1, thân HTML, thẻ SEO, cache public", async () => {
    const { response, html, fetchMock } = await render("cau-chuyen", () => Response.json(PAGE));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("public");
    expect(fetchMock.mock.calls[0]?.[0].url).toMatch(/\/api\/public\/pages\/cau-chuyen$/);
    expect(html).toContain("<h2>Từ đồi quế</h2><p>Nội dung trang.</p>");
    expect(html).toMatch(/<h1[^>]*>Câu chuyện của chúng tôi<\/h1>/);
    expect(html).toContain("<title>Câu chuyện của chúng tôi | Quế Văn Yên</title>");
    expect(html).toContain('content="Gia đình làm quế ở Văn Yên."');
    expect(html).toMatch(/rel="canonical" href="https?:\/\/[^"/]+\/cau-chuyen"/);
    expect(html).toContain('property="og:title"');
    expect(html).toContain("BreadcrumbList");
    expect(html).not.toContain('name="robots"');
  });

  it("có seo_title thì dùng, thiếu seo_description thì lấy tiêu đề", async () => {
    const { html } = await render("cau-chuyen", () =>
      Response.json({ ...PAGE, seo_title: "Tiêu đề riêng", seo_description: null }),
    );
    expect(html).toContain("<title>Tiêu đề riêng</title>");
    expect(html).toContain('name="description" content="Câu chuyện của chúng tôi"');
  });

  it("có og_image_url thì ra og:image là đường dẫn tuyệt đối", async () => {
    const { html } = await render("cau-chuyen", () =>
      Response.json({ ...PAGE, og_image_url: "/media/cau-chuyen/og.jpg" }),
    );
    expect(html).toMatch(
      /<meta property="og:image" content="https?:\/\/[^"]+\/media\/cau-chuyen\/og\.jpg"/,
    );
  });

  it("og_image_url null thì không ra og:image", async () => {
    const { html } = await render("cau-chuyen", () => Response.json(PAGE));
    expect(html).not.toContain('property="og:image"');
  });

  it("API lỗi: 503, không cache, noindex", async () => {
    const { response, html } = await render(
      "cau-chuyen",
      () => new Response("lỗi", { status: 500 }),
    );
    expect(response.status).toBe(503);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("retry-after")).toBe("30");
    expect(html).toContain("Tạm thời chưa xem được trang này");
    expect(html).toContain('content="noindex, nofollow"');
  });

  it.each(["lien-he", "chinh-sach-bao-mat", "chinh-sach-doi-tra", "chinh-sach-van-chuyen"])(
    "/%s dựng từ site_page lúc có yêu cầu",
    async (slug) => {
      const { response, html, fetchMock } = await render(slug, () =>
        Response.json({ ...PAGE, slug, title: "Trang từ site_page" }),
      );
      expect(response.status).toBe(200);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(new URL(fetchMock.mock.calls[0]?.[0].url ?? "").pathname).toBe(
        `/api/public/pages/${slug}`,
      );
      expect(html).toMatch(/<h1[^>]*>Trang từ site_page<\/h1>/);
    },
  );

  // API trả 404 cho cả trang DRAFT lẫn slug không tồn tại (backend/website/services.py).
  it.each(["lien-he", "chinh-sach-bao-mat", "khong-co"])(
    "/%s: API trả 404 thì trang 404",
    async (slug) => {
      const { response, html, fetchMock } = await render(slug, () =>
        Response.json({ code: "NOT_FOUND" }, { status: 404 }),
      );
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(response.status).toBe(404);
      expect(response.headers.get("cache-control")).toBe("private, no-store");
      expect(html).toContain("Không tìm thấy trang");
      expect(html).toContain('content="noindex, nofollow"');
    },
  );

  it.each(["wp-login.php", "Cau-Chuyen", "a--b", "a".repeat(121)])(
    "slug sai khuôn %j: 404, không gọi API",
    async (slug) => {
      const { response, html, fetchMock } = await render(slug, () => Response.json(PAGE));
      expect(fetchMock).not.toHaveBeenCalled();
      expect(response.status).toBe(404);
      expect(response.headers.get("cache-control")).toBe("private, no-store");
      expect(html).toContain("Không tìm thấy trang");
    },
  );
});
