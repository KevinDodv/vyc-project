// Dựng nội dung /sitemap.xml và /robots.txt (frontend-seo.md 6.4, TK 8.1). Hàm thuần, không gọi API.

/** Đường dẫn (tương đối) sang URL tuyệt đối, trang truyền `absoluteUrl` (lib/url.ts). */
export type ToUrl = (path: string) => string;

export type SitemapItem = { slug: string; updated_at?: string | null };

export type SitemapEntry = { path: string; lastmod?: string | null };

/** Slug trang tĩnh nằm ở gốc nên không được trùng khu bị chặn. */
const BLOCKED_ROOT_SLUGS = new Set(["q", "quan-ly"]);

/** Slug rỗng, "." hoặc "..": URL chuẩn hoá thành trang khác, nên bỏ. */
function isUsableSlug(slug: string): boolean {
  return slug !== "" && slug !== "." && slug !== "..";
}

/** Trang chủ, danh sách, sản phẩm và trang tĩnh. Hai danh sách vào chỉ gồm mục đã đăng (API công khai). */
export function sitemapEntries(products: SitemapItem[], pages: SitemapItem[]): SitemapEntry[] {
  return [
    { path: "/" },
    { path: "/san-pham" },
    ...products
      .filter((p) => isUsableSlug(p.slug))
      .map((p) => ({ path: `/san-pham/${encodeURIComponent(p.slug)}`, lastmod: p.updated_at })),
    ...pages
      .filter((p) => isUsableSlug(p.slug) && !BLOCKED_ROOT_SLUGS.has(p.slug.toLowerCase()))
      .map((p) => ({ path: `/${encodeURIComponent(p.slug)}`, lastmod: p.updated_at })),
  ];
}

const XML_ENTITIES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&apos;",
};

/** Ký tự không hợp lệ trong XML 1.0 (điều khiển, surrogate lẻ, U+FFFE, U+FFFF). */
const XML_INVALID = /[^\t\n\r\u{20}-\u{D7FF}\u{E000}-\u{FFFD}\u{10000}-\u{10FFFF}]/gu;

/** Thay & < > " ' bằng thực thể XML; bỏ ký tự không hợp lệ trong XML 1.0. */
export function escapeXml(s: string): string {
  return s.replace(XML_INVALID, "").replace(/[&<>"']/g, (c) => XML_ENTITIES[c] ?? c);
}

/** W3C Datetime theo UTC, đến giây. Thiếu hoặc không đọc được thì null (bỏ thẻ lastmod). */
export function w3cDate(value: string | null | undefined): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString().replace(/\.\d{3}Z$/, "Z");
}

export function buildSitemapXml(entries: SitemapEntry[], toUrl: ToUrl): string {
  const urls = entries.map((entry) => {
    const lastmod = w3cDate(entry.lastmod);
    const tag = lastmod ? `<lastmod>${lastmod}</lastmod>` : "";
    return `  <url><loc>${escapeXml(toUrl(entry.path))}</loc>${tag}</url>`;
  });
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls,
    "</urlset>",
    "",
  ].join("\n");
}

/** `Disallow: /quan-ly` không có "/" cuối để chặn cả chính trang /quan-ly. */
export function buildRobotsTxt(toUrl: ToUrl): string {
  return [
    "User-agent: *",
    "Disallow: /q/",
    "Disallow: /quan-ly",
    "Disallow: /api/",
    `Sitemap: ${toUrl("/sitemap.xml")}`,
    "",
  ].join("\n");
}
