// Kênh mua lọc từ BUSINESS.sameAs (TK 8.2).
import { buyLinkLabel, withUtm } from "../../lib/buy";

export interface HomeLink {
  href: string;
  label: string;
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
