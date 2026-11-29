// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import {
  bindSeoCounters,
  bindSlugField,
  formatUpdatedAt,
  pageHeadFields,
  pageListApiQuery,
  pageListUrl,
  parsePageListQuery,
  publicHref,
} from "./_site-page";

const parse = (search: string) => parsePageListQuery(new URLSearchParams(search));

describe("query danh sách trang tĩnh", () => {
  it("lọc theo Nháp / Đã đăng; giá trị khác (ACTIVE, INACTIVE) bỏ qua", () => {
    expect(parse("status=DRAFT").status).toBe("DRAFT");
    expect(parse("status=PUBLISHED").status).toBe("PUBLISHED");
    expect(parse("status=ACTIVE").status).toBe("");
    expect(parse("status=INACTIVE").status).toBe("");
  });

  it("gửi API đúng tên tham số, bỏ ô trống", () => {
    expect(pageListApiQuery(parse(""))).toEqual({ page: 1, page_size: 50 });
    expect(pageListApiQuery(parse("q=+quế+&status=DRAFT&page=2"))).toEqual({
      q: "quế",
      status: "DRAFT",
      page: 2,
      page_size: 50,
    });
  });

  it("đường dẫn phân trang giữ bộ lọc, bỏ giá trị mặc định", () => {
    expect(pageListUrl(parse(""))).toBe("/quan-ly/trang-tinh");
    expect(pageListUrl(parse("q=que&status=PUBLISHED&page=3&page_size=20"))).toBe(
      "/quan-ly/trang-tinh?q=que&status=PUBLISHED&page=3&page_size=20",
    );
  });
});

describe("publicHref", () => {
  it("chỉ trang đã đăng có liên kết «Xem trên web»", () => {
    expect(publicHref({ slug: "lien-he", status: "PUBLISHED" })).toBe("/lien-he");
    expect(publicHref({ slug: "lien-he", status: "DRAFT" })).toBeNull();
  });
});

describe("formatUpdatedAt", () => {
  it("đổi sang giờ Việt Nam", () => {
    expect(formatUpdatedAt("2026-11-28T18:05:00Z")).toBe("29/11/2026 01:05");
  });
  it("chuỗi lạ giữ nguyên", () => {
    expect(formatUpdatedAt("x")).toBe("x");
  });
});

describe("pageHeadFields", () => {
  it("tạo mới: tiêu đề và slug bắt buộc, để trống", () => {
    expect(pageHeadFields().map((f) => [f.name, f.required, f.value])).toEqual([
      ["title", true, ""],
      ["slug", true, ""],
    ]);
  });
});

describe("bindSeoCounters", () => {
  it("đếm lúc mở và theo từng lần gõ, cảnh báo khi quá số khuyến nghị", () => {
    document.body.innerHTML = `
      <input name="seo_title" value="Câu chuyện" />
      <p data-seo-counter="seo_title"></p>
      <textarea name="seo_description"></textarea>
      <p data-seo-counter="seo_description"></p>`;
    bindSeoCounters(document);
    const counter = (name: string) =>
      document.querySelector<HTMLElement>(`[data-seo-counter="${name}"]`);
    expect(counter("seo_title")?.textContent).toBe("10/60 (tối đa 70)");
    expect(counter("seo_description")?.textContent).toBe("0/160 (tối đa 170)");

    const title = document.querySelector<HTMLInputElement>('[name="seo_title"]');
    if (!title) throw new Error("thiếu ô");
    title.value = "a".repeat(61);
    title.dispatchEvent(new Event("input"));
    expect(counter("seo_title")?.textContent).toContain("61/60 (tối đa 70)");
    expect(counter("seo_title")?.dataset.level).toBe("warn");
  });
});

describe("bindSlugField", () => {
  it("đổi chữ có dấu thành slug khi rời ô; toàn ký hiệu thì giữ để API báo lỗi", () => {
    document.body.innerHTML = '<input name="slug" />';
    bindSlugField(document);
    const field = document.querySelector<HTMLInputElement>('[name="slug"]');
    if (!field) throw new Error("thiếu ô");
    const type = (text: string) => {
      field.value = text;
      field.dispatchEvent(new Event("change"));
      return field.value;
    };
    expect(type(" Câu Chuyện / Đồi quế ")).toBe("cau-chuyen-doi-que");
    expect(type("lien-he")).toBe("lien-he");
    expect(type("///")).toBe("///");
  });
});
