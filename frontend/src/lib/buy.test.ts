import { describe, expect, it } from "vitest";
import { buyButtonText, buyLinkLabel, telHref, withUtm } from "./buy";

describe("buy.ts", () => {
  it("chữ nút mua theo kênh; tên kênh giữ nguyên cho chân trang và trang chủ", () => {
    expect((["shopee", "tiktok", "zalo", "other"] as const).map(buyButtonText)).toEqual([
      "Mua trên Shopee",
      "TikTok Shop",
      "Đặt qua Zalo",
      "Mua tại cửa hàng",
    ]);
    expect(buyLinkLabel("shopee")).toBe("Shopee");
  });

  it("gắn utm_source, không ghi đè giá trị có sẵn, URL hỏng giữ nguyên", () => {
    expect(withUtm("https://shopee.vn/a?x=1")).toBe("https://shopee.vn/a?x=1&utm_source=website");
    expect(withUtm("https://shopee.vn/a?utm_source=ads")).toBe(
      "https://shopee.vn/a?utm_source=ads",
    );
    expect(withUtm("khong-phai-url")).toBe("khong-phai-url");
  });

  it.each([
    ["0912 345 678", "tel:0912345678"],
    ["0216.383.4567", "tel:02163834567"],
    ["+84 912-345-678", "tel:+84912345678"],
    ["84912345678", "tel:+84912345678"],
  ])("số thật %s thành link gọi", (phone, href) => {
    expect(telHref(phone)).toBe(href);
  });

  it.each(["[SĐT giữ chỗ]", "", "12345", "0912 345 678 hoặc 0987"])(
    "«%s» không thành link gọi",
    (phone) => {
      expect(telHref(phone)).toBeNull();
    },
  );
});
