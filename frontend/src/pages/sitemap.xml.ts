import type { APIRoute } from "astro";
import { callApi, publicApi } from "../lib/api/server";
import { CACHE_FEED } from "../lib/cache";
import { fetchAllProducts, xmlUnavailable } from "../lib/feed";
import { buildSitemapXml, sitemapEntries } from "../lib/seo-sitemap";
import { demoEnabled } from "../lib/trace/source";
import { absoluteUrl } from "../lib/url";

export const prerender = false;

const UNAVAILABLE = "Tạm thời chưa tạo được sitemap";

export const GET: APIRoute = async ({ request }) => {
  const api = publicApi(request, "anon");
  const [products, pages] = await Promise.all([
    fetchAllProducts(api),
    callApi(() => api.GET("/api/public/pages")),
  ]);
  // 404 từ API danh sách cũng là hỏng: sitemap không có trạng thái «không tìm thấy».
  if (products.kind !== "ok") {
    return xmlUnavailable(
      UNAVAILABLE,
      products.kind === "unavailable" ? products.retryAfter : undefined,
    );
  }
  if (pages.kind !== "ok") {
    return xmlUnavailable(UNAVAILABLE, pages.kind === "unavailable" ? pages.retryAfter : undefined);
  }
  // Trang chính sách và /lien-he chỉ vào qua `pages` (đã đăng). /truy-xuat mang noindex khi
  // chức năng truy xuất chưa mở, nên chỉ khai khi mở.
  const entries = sitemapEntries(products.data, pages.data);
  if (demoEnabled()) entries.push({ path: "/truy-xuat" });
  return new Response(buildSitemapXml(entries, absoluteUrl), {
    headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": CACHE_FEED },
  });
};
