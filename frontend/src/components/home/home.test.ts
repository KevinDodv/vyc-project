// Lọc kênh mua từ BUSINESS.sameAs. Test render trang chủ ở components/site/home/home.test.ts.

import { describe, expect, it } from "vitest";
import { salesChannels } from "./home";

describe("salesChannels", () => {
  it("chưa có URL thì không kênh nào", () => {
    expect(salesChannels([])).toEqual([]);
  });

  it.each([
    "[link Shopee giữ chỗ]",
    "",
    "javascript:alert(1)",
    "//shopee.vn/quevanyen",
    "https://shopee.vn/",
    "https://zalo.me",
    "https://facebook.com/quevanyen",
    "https://shopee.vn.example.com/quevanyen",
    "https://khongphaishopee.vn/quevanyen",
  ])("không coi %j là kênh mua", (url) => {
    expect(salesChannels([url])).toEqual([]);
  });

  it("nhận ba kênh, gắn utm_source, thứ tự Shopee, TikTok Shop, Zalo", () => {
    const channels = salesChannels([
      "https://zalo.me/0900000000",
      "https://www.tiktok.com/@quevanyen",
      "https://shopee.vn/quevanyen",
    ]);
    expect(channels.map((c) => [c.channel, c.label, c.href])).toEqual([
      ["shopee", "Shopee", "https://shopee.vn/quevanyen?utm_source=website"],
      ["tiktok", "TikTok Shop", "https://www.tiktok.com/@quevanyen?utm_source=website"],
      ["zalo", "Zalo", "https://zalo.me/0900000000?utm_source=website"],
    ]);
  });

  it("mỗi kênh một link, lấy link đầu", () => {
    const channels = salesChannels(["https://shopee.vn/mot", "https://shopee.vn/hai"]);
    expect(channels.map((c) => c.href)).toEqual(["https://shopee.vn/mot?utm_source=website"]);
  });
});
