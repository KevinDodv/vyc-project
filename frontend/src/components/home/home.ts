// Logic ẩn/hiện của trang chủ (TK 8.1: câu chuyện, sản phẩm nổi bật, kênh mua).
import { buyLinkLabel, withUtm } from "../../lib/buy";

/** Trang tĩnh mà đoạn câu chuyện dẫn tới. */
const STORY_PAGES = [
  { slug: "cau-chuyen", label: "Đọc câu chuyện của chúng tôi" },
  { slug: "vung-que-van-yen", label: "Tìm hiểu vùng quế Văn Yên" },
] as const;

export interface HomeLink {
  href: string;
  label: string;
}

/** Chỉ link tới trang có trong danh sách đã đăng (GET /api/public/pages), tránh dẫn khách vào 404. */
export function publishedStoryLinks(published: readonly { slug: string }[]): HomeLink[] {
  const slugs = new Set(published.map((p) => p.slug));
  return STORY_PAGES.filter((p) => slugs.has(p.slug)).map((p) => ({
    href: `/${encodeURIComponent(p.slug)}`,
    label: p.label,
  }));
}

const CHANNEL_DOMAINS = [
  { channel: "shopee", domains: ["shopee.vn", "shope.ee"] },
  { channel: "tiktok", domains: ["tiktok.com"] },
  { channel: "zalo", domains: ["zalo.me"] },
] as const;

export interface SalesChannel extends HomeLink {
  channel: (typeof CHANNEL_DOMAINS)[number]["channel"];
}

function parseUrl(url: string): URL | null {
  try {
    return new URL(url);
  } catch {
    return null;
  }
}

/** Kênh mua (TK 8.2: Shopee, TikTok Shop, Zalo) lọc từ BUSINESS.sameAs. Bỏ chữ giữ chỗ, link không
 *  phải http(s), tên miền khác và trang gốc của sàn (chưa trỏ tới cửa hàng nào). Mỗi kênh lấy link
 *  đầu tiên, theo thứ tự cố định. */
export function salesChannels(urls: readonly string[]): SalesChannel[] {
  const shops = urls.flatMap((raw) => {
    const url = parseUrl(raw);
    return url && /^https?:$/.test(url.protocol) && url.pathname !== "/" ? [url] : [];
  });
  return CHANNEL_DOMAINS.flatMap(({ channel, domains }) => {
    const match = shops.find((u) =>
      domains.some((d) => u.hostname === d || u.hostname.endsWith(`.${d}`)),
    );
    return match ? [{ channel, href: withUtm(match.href), label: buyLinkLabel(channel) }] : [];
  });
}
