import type { APIRoute } from "astro";
import { publicApi } from "../../lib/api/server";
import { CACHE_FEED } from "../../lib/cache";
import { buildMerchantFeed, fetchAllProducts, xmlUnavailable } from "../../lib/feed";
import { absoluteUrl } from "../../lib/url";

export const prerender = false;

export const GET: APIRoute = async ({ request }) => {
  const products = await fetchAllProducts(publicApi(request, "anon"));
  if (products.kind !== "ok") {
    return xmlUnavailable(
      "Tạm thời chưa tạo được feed sản phẩm",
      products.kind === "unavailable" ? products.retryAfter : undefined,
    );
  }
  return new Response(buildMerchantFeed(products.data, absoluteUrl), {
    headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": CACHE_FEED },
  });
};
