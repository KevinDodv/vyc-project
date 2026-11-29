import { describe, expect, it } from "vitest";
import { lookupCode, normalizeCode, normalizeSerial } from "./code";

describe("BR-16 chuẩn hoá serial", () => {
  it("viết hoa, bỏ gạch nối và khoảng trắng", () => {
    expect(normalizeSerial("  abcde-fgh jk ")).toBe("ABCDEFGHJK");
  });

  it("đổi O→0, I và L→1", () => {
    expect(normalizeSerial("oOiIlL2345")).toBe("0011112345");
  });

  it("sai độ dài hoặc có ký tự ngoài Crockford thì null", () => {
    expect(normalizeSerial("ABCDEFGHJ")).toBeNull();
    expect(normalizeSerial("ABCDEFGHJKM")).toBeNull();
    expect(normalizeSerial("ABCDEFGHJU")).toBeNull();
    expect(normalizeSerial("")).toBeNull();
  });

  it("mã lô phụ liệu không phải serial", () => {
    expect(normalizeSerial("Q-2610-01")).toBeNull();
    expect(normalizeSerial("CAM-2609-01")).toBeNull();
  });
});

describe("normalizeCode", () => {
  it("mã mẫu giữ nguyên gạch nối và chữ O", () => {
    expect(normalizeCode(" demo-ok ")).toBe("DEMO-OK");
    expect(normalizeCode("Demo-Recalled")).toBe("DEMO-RECALLED");
  });

  it("serial đi qua BR-16", () => {
    expect(normalizeCode("abcde-fghjk")).toBe("ABCDEFGHJK");
  });
});

describe("lookupCode cho ô nhập tay", () => {
  it("mã sai định dạng nhưng đặt được vào URL: trim, viết hoa", () => {
    expect(lookupCode(" q-2610-01 ")).toBe("Q-2610-01");
  });

  it.each(["", "   ", ".", "..", "../quan-ly", "a/b", "a\\b", "mã có dấu", "A\u0000B"])(
    "không đặt được vào đường dẫn: %j",
    (raw) => {
      expect(lookupCode(raw)).toBeNull();
    },
  );

  it("quá dài thì null", () => {
    expect(lookupCode("A".repeat(41))).toBeNull();
  });
});
