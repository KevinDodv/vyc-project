// Phần chung của /feed/google-merchant.xml và /sitemap.xml: đọc hết sản phẩm, dựng RSS Merchant
// (frontend-seo.md 7.5).
import type { Client } from "openapi-fetch";
import type { paths as PublicPaths } from "./api/public";
import { type ApiOutcome, callApi } from "./api/server";
import { BRAND } from "./business";
import { CACHE_PRIVATE } from "./cache";
import { clampDescription, offerOf, type PublicProductOut } from "./seo";
import { escapeXml, type ToUrl } from "./seo-sitemap";

/** Trần `limit` của GET /api/public/products (MAX_LIMIT ở backend). */
export const PRODUCT_PAGE_LIMIT = 100;
/** Trần an toàn số trang đọc cho một lần dựng feed hoặc sitemap. */
export const MAX_PRODUCT_PAGES = 50;

/** Giới hạn độ dài của Merchant Center. */
const TITLE_MAX = 150;
const DESCRIPTION_MAX = 5000;

/** Mọi sản phẩm đã đăng, đọc theo `offset` tới khi một trang trả ít hơn `limit`.
 *  Một trang lỗi thì cả lần đọc là `unavailable`, không trả danh sách thiếu.
 *  Slug lặp (sản phẩm đổi thứ tự giữa hai trang) chỉ giữ một. */
export async function fetchAllProducts(
  api: Client<PublicPaths>,
): Promise<ApiOutcome<PublicProductOut[]>> {
  const bySlug = new Map<string, PublicProductOut>();
  for (let page = 0; page < MAX_PRODUCT_PAGES; page++) {
    const query = { limit: PRODUCT_PAGE_LIMIT, offset: page * PRODUCT_PAGE_LIMIT };
    const result = await callApi(() => api.GET("/api/public/products", { params: { query } }));
    if (result.kind !== "ok") return result;
    for (const product of result.data) bySlug.set(product.slug, product);
    if (result.data.length < PRODUCT_PAGE_LIMIT) return { kind: "ok", data: [...bySlug.values()] };
  }
  console.warn(
    `product_list_truncated: dừng ở trần ${MAX_PRODUCT_PAGES} trang, còn sản phẩm chưa đọc`,
  );
  return { kind: "ok", data: [...bySlug.values()] };
}

/** API lỗi thì 503 + no-store, không trả file thiếu hoặc rỗng (frontend-seo.md 5.2). */
export function xmlUnavailable(message: string, retryAfter = "30"): Response {
  return new Response(message, {
    status: 503,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": CACHE_PRIVATE,
      "Retry-After": retryAfter,
    },
  });
}

/** Bỏ thẻ HTML lỡ gõ vào ô chữ, gộp khoảng trắng. «< 12%» không phải thẻ nên giữ nguyên. */
function plainText(value: string | null | undefined): string {
  return (value ?? "")
    .replace(/<\/?[a-z][^<>]*>/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Tên kèm quy cách; tên đã kết thúc bằng quy cách thì không lặp («… 10 ml 10 ml»). */
function feedTitle(p: PublicProductOut): string {
  const name = plainText(p.name);
  const spec = plainText(p.spec);
  const repeated = name.toLowerCase().endsWith(` ${spec.toLowerCase()}`);
  return repeated ? name : `${name} ${spec}`.trim();
}

function element(name: string, value: string): string {
  return `      <${name}>${escapeXml(value)}</${name}>`;
}

/** null khi thiếu giá hoặc ảnh: Merchant từ chối item như vậy nên bỏ khỏi feed và ghi log. */
function feedItem(p: PublicProductOut, toUrl: ToUrl): string | null {
  const offer = offerOf(p);
  const image = p.og_image || p.images[0]?.url;
  if (!offer || !image) {
    const missing = [!offer && "giá", !image && "ảnh"].filter(Boolean).join(", ");
    console.warn(`feed_item_skipped: sku=${JSON.stringify(p.sku)} thiếu ${missing}`);
    return null;
  }
  const title = clampDescription(feedTitle(p), TITLE_MAX);
  const description = plainText(p.short_description) || plainText(p.seo_description) || title;
  return [
    "    <item>",
    element("g:id", p.sku),
    element("g:title", title),
    element("g:description", clampDescription(description, DESCRIPTION_MAX)),
    element("g:link", toUrl(`/san-pham/${encodeURIComponent(p.slug)}`)),
    element("g:image_link", toUrl(image)),
    element("g:price", `${offer.price} VND`),
    element("g:availability", offer.availability),
    element("g:brand", BRAND),
    element("g:condition", "new"),
    element("g:identifier_exists", "no"),
    "    </item>",
  ].join("\n");
}

/** RSS 2.0 với namespace `g:`. `toUrl` là `absoluteUrl` (lib/url.ts). */
export function buildMerchantFeed(products: PublicProductOut[], toUrl: ToUrl): string {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">',
    "  <channel>",
    `    <title>${escapeXml(BRAND)}</title>`,
    `    <link>${escapeXml(toUrl("/"))}</link>`,
    `    <description>${escapeXml(`Sản phẩm của ${BRAND}`)}</description>`,
    ...products.map((p) => feedItem(p, toUrl)).filter((item) => item !== null),
    "  </channel>",
    "</rss>",
    "",
  ].join("\n");
}
