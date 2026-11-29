// Gắn UTM cho link sàn (TK 8.3). Consent, GTM và sự kiện GA4 nằm ở consent.test.ts.
import { describe, expect, it } from "vitest";
import { withUtm } from "./buy";

describe("withUtm", () => {
  it.each([
    ["https://shopee.vn/x", "https://shopee.vn/x?utm_source=website"],
    ["https://shopee.vn/x?sp=1#mua", "https://shopee.vn/x?sp=1&utm_source=website#mua"],
    ["https://shopee.vn/x?utm_medium=cpc", "https://shopee.vn/x?utm_medium=cpc&utm_source=website"],
  ])("%s: gắn utm_source=website", (url, expected) => {
    expect(withUtm(url)).toBe(expected);
  });

  it.each(["https://shopee.vn/x?utm_source=tiktok", "https://shopee.vn/x?utm_source="])(
    "%s: đã có utm_source thì giữ nguyên",
    (url) => {
      expect(withUtm(url)).toBe(url);
    },
  );

  it("URL hỏng trả nguyên chuỗi", () => {
    expect(withUtm("không phải url")).toBe("không phải url");
  });
});
