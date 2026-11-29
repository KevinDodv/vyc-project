// Route /sitemap.xml: đọc hết sản phẩm, trang tĩnh chỉ lấy từ API, /truy-xuat theo chế độ truy xuất.
// Phần dựng XML (hàm thuần) test ở seo-sitemap.test.ts.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "../pages/sitemap.xml";

const ORIGIN = "https://quevanyen.example"; // khớp tests/stubs/astro-env-server.ts
const updated_at = "2026-11-20T02:00:00Z";

const POLICY_AND_CONTACT = [
  "lien-he",
  "chinh-sach-bao-mat",
  "chinh-sach-doi-tra",
  "chinh-sach-van-chuyen",
];

/** API giả: /products cắt theo limit, offset; /pages chỉ trả trang đã đăng như backend. */
function stubApi({ products = 1, pages = [] as string[], pagesStatus = 200 } = {}) {
  const all = Array.from({ length: products }, (_, i) => ({ slug: `sp-${i}`, updated_at }));
  vi.stubGlobal("fetch", async (request: Request) => {
    const url = new URL(request.url);
    if (url.pathname === "/api/public/pages") {
      return Response.json(
        pages.map((slug) => ({ slug, title: slug, updated_at })),
        { status: pagesStatus },
      );
    }
    expect(url.pathname).toBe("/api/public/products");
    const offset = Number(url.searchParams.get("offset"));
    const limit = Number(url.searchParams.get("limit"));
    return Response.json(all.slice(offset, offset + limit));
  });
}

async function get() {
  const response = await GET({
    request: new Request("http://localhost/sitemap.xml"),
  } as Parameters<typeof GET>[0]);
  const xml = await response.text();
  const paths = [...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) =>
    (m[1] ?? "").replace(ORIGIN, ""),
  );
  return { response, paths };
}

/** Như bản build: không phải dev, TRACE_DEMO chưa đặt. */
beforeEach(() => {
  vi.stubEnv("DEV", false);
  vi.stubEnv("TRACE_DEMO", "");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("GET /sitemap.xml", () => {
  it("120 sản phẩm đều có mặt, không cắt ở 100", async () => {
    stubApi({ products: 120 });
    const { response, paths } = await get();
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("public, max-age=3600");
    const productPaths = paths.filter((p) => p.startsWith("/san-pham/"));
    expect(productPaths).toHaveLength(120);
    expect(new Set(productPaths).size).toBe(120);
    expect(productPaths).toContain("/san-pham/sp-119");
  });

  it("trang liên hệ và 3 trang chính sách đã đăng thì vào, mỗi trang một lần", async () => {
    stubApi({ pages: POLICY_AND_CONTACT });
    const { paths } = await get();
    for (const slug of POLICY_AND_CONTACT) {
      expect(paths.filter((p) => p === `/${slug}`)).toHaveLength(1);
    }
  });

  it("trang DRAFT (API không trả) thì không vào sitemap", async () => {
    stubApi({ pages: ["chinh-sach-bao-mat"] });
    const { paths } = await get();
    expect(paths).toEqual(["/", "/san-pham", "/san-pham/sp-0", "/chinh-sach-bao-mat"]);
  });

  it("truy xuất chưa mở (/truy-xuat noindex): không liệt kê /truy-xuat", async () => {
    stubApi();
    const { paths } = await get();
    expect(paths).not.toContain("/truy-xuat");
  });

  it("TRACE_DEMO=1: có /truy-xuat, vẫn không có /q/", async () => {
    vi.stubEnv("TRACE_DEMO", "1");
    stubApi({ pages: ["q"] });
    const { paths } = await get();
    expect(paths.filter((p) => p === "/truy-xuat")).toHaveLength(1);
    expect(paths.filter((p) => p === "/q" || p.startsWith("/q/"))).toEqual([]);
  });

  it("API trang tĩnh lỗi: 503, không cache", async () => {
    stubApi({ pagesStatus: 500 });
    const { response, paths } = await get();
    expect(response.status).toBe(503);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(paths).toEqual([]);
  });
});
