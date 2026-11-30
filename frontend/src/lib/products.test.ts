import { describe, expect, it } from "vitest";
import { product } from "./fixtures";
import { mergeFeatured } from "./products";

const p = (slug: string) => product({ slug });

describe("mergeFeatured", () => {
  it("giữ nguyên thứ tự nổi bật rồi bù theo slug, không trùng, cắt còn 8", () => {
    const recent = ["a", "c", "d", "e", "f", "g", "h", "i"].map(p);
    const out = mergeFeatured([p("b"), p("a")], recent);
    expect(out.map((x) => x.slug)).toEqual(["b", "a", "c", "d", "e", "f", "g", "h"]);
  });
  it("nổi bật rỗng thì lấy sản phẩm mới cập nhật", () => {
    expect(mergeFeatured([], [p("a"), p("b")]).map((x) => x.slug)).toEqual(["a", "b"]);
  });
  it("đã đủ 8 nổi bật thì không lấy thêm", () => {
    const slugs = ["1", "2", "3", "4", "5", "6", "7", "8"];
    expect(mergeFeatured(slugs.map(p), [p("x")]).map((x) => x.slug)).toEqual(slugs);
  });
});
