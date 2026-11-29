import type { APIRoute } from "astro";
import { callApi, publicApi } from "../lib/api/server";
import { CACHE_FEED, CACHE_PRIVATE } from "../lib/cache";
import { buildSitemapXml, sitemapEntries } from "../lib/seo-sitemap";
import { absoluteUrl } from "../lib/url";

export const prerender = false;

/** Trần `limit` của GET /api/public/products (MAX_LIMIT ở backend); API chưa phân trang. */
const PRODUCT_LIMIT = 100;

/** API lỗi thì 503 + no-store, không trả sitemap thiếu hoặc rỗng (frontend-seo.md 5.2). */
function unavailable(retryAfter = "30"): Response {
  return new Response("Tạm thời chưa tạo được sitemap", {
    status: 503,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": CACHE_PRIVATE,
      "Retry-After": retryAfter,
    },
  });
}

export const GET: APIRoute = async ({ request }) => {
  const api = publicApi(request, "anon");
  const [products, pages] = await Promise.all([
    callApi(() => api.GET("/api/public/products", { params: { query: { limit: PRODUCT_LIMIT } } })),
    callApi(() => api.GET("/api/public/pages")),
  ]);
  // 404 từ API danh sách cũng là hỏng: sitemap không có trạng thái «không tìm thấy».
  if (products.kind !== "ok") {
    return unavailable(products.kind === "unavailable" ? products.retryAfter : undefined);
  }
  if (pages.kind !== "ok") {
    return unavailable(pages.kind === "unavailable" ? pages.retryAfter : undefined);
  }
  const xml = buildSitemapXml(sitemapEntries(products.data, pages.data), absoluteUrl);
  return new Response(xml, {
    headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": CACHE_FEED },
  });
};
