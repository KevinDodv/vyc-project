import type { components } from "./api/public";

type Channel = components["schemas"]["BuyLink"]["channel"];

const LABELS: Record<Channel, string> = {
  shopee: "Shopee",
  tiktok: "TikTok Shop",
  zalo: "Zalo",
  other: "cửa hàng",
};

export function buyLinkLabel(channel: Channel): string {
  return LABELS[channel];
}

const BUTTON_TEXTS: Record<Channel, string> = {
  shopee: "Mua trên Shopee",
  tiktok: "TikTok Shop",
  zalo: "Đặt qua Zalo",
  other: "Mua tại cửa hàng",
};

/** Chữ trên nút mua ở trang chi tiết. `buyLinkLabel` chỉ là tên kênh (chân trang, trang chủ dùng). */
export function buyButtonText(channel: Channel): string {
  return BUTTON_TEXTS[channel];
}

/** Link gọi điện. null khi số còn là chữ giữ chỗ hoặc không phải số VN (0…, +84…, 84…),
 *  để trang không in link hỏng. */
export function telHref(phone: string): string | null {
  const digits = phone.replace(/[\s.()-]/g, "");
  if (!/^(?:\+?84|0)\d{9,10}$/.test(digits)) return null;
  return `tel:${digits.startsWith("84") ? `+${digits}` : digits}`;
}

/** Gắn utm_source=website vào link sàn (TK 8.3), làm ở server lúc render nên không cần JS.
 *  URL hỏng thì trả nguyên chuỗi (backend đã chỉ cho http/https lọt ra). */
export function withUtm(url: string): string {
  try {
    const u = new URL(url);
    if (!u.searchParams.has("utm_source")) u.searchParams.set("utm_source", "website");
    return u.toString();
  } catch {
    return url;
  }
}
