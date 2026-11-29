// Render form và danh sách trang tĩnh theo vai (cùng cách dựng như components/admin/catalog/render.test.ts).

import { getViteConfig } from "astro/config";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createViteServer } from "vitest/node";
import type { SitePage } from "./_site-page";

let server: Awaited<ReturnType<typeof createViteServer>>;
let container: AstroContainer;

beforeAll(async () => {
  const config = await getViteConfig({})({ command: "serve", mode: "test" });
  server = await createViteServer({
    ...config,
    server: { middlewareMode: true },
    appType: "custom",
  });
  container = await AstroContainer.create();
}, 60000);

afterAll(async () => {
  await server.close();
});

const FORM = "/src/pages/quan-ly/trang-tinh/_PageForm.astro";
const LIST = "/src/pages/quan-ly/trang-tinh/_PageList.astro";

async function render(path: string, props: Record<string, unknown>): Promise<string> {
  const mod = await server.ssrLoadModule(path);
  return container.renderToString(mod.default, { props });
}

const page: SitePage = {
  id: 7,
  slug: "cau-chuyen",
  title: "Câu chuyện",
  body_md: "## Quế <Văn Yên>",
  seo_title: null,
  seo_description: null,
  og_image_url: null,
  status: "PUBLISHED",
  created_at: "2026-11-28T00:00:00Z",
  updated_at: "2026-11-28T18:05:00Z",
};

/** Thẻ mở của ô nhập theo `name`. */
const control = (html: string, name: string) =>
  html.match(new RegExp(`<(?:input|textarea|select)\\b[^>]*name="${name}"[^>]*>`))?.[0] ?? "";

const NAMES = [
  "title",
  "slug",
  "body_md",
  "seo_title",
  "seo_description",
  "og_image_url",
  "status",
];

describe("_PageForm", () => {
  it("OWNER sửa trang đã đăng: đủ ô, PATCH, có «Xem trên web» và nút Lưu", async () => {
    const html = await render(FORM, { page, role: "OWNER" });
    for (const name of NAMES) {
      expect(control(html, name)).not.toBe("");
      expect(control(html, name)).not.toContain("disabled");
    }
    expect(control(html, "body_md")).toContain("font-mono");
    expect(html).toContain("## Quế &lt;Văn Yên&gt;");
    expect(html).toContain('data-api-path="/site-pages/7"');
    expect(html).toContain('data-method="PATCH"');
    expect(html).toMatch(/href="\/cau-chuyen"[^>]*data-public-link/);
    expect(html).toContain('data-action="save"');
    for (const value of ["DRAFT", "PUBLISHED", "INACTIVE"]) {
      expect(html).toContain(`value="${value}"`);
    }
  });

  it("trang nháp không có «Xem trên web»", async () => {
    const html = await render(FORM, { page: { ...page, status: "DRAFT" }, role: "OWNER" });
    expect(html).not.toContain("data-public-link");
  });

  it("WORKSHOP: mọi ô bị khoá, không có nút Lưu", async () => {
    const html = await render(FORM, { page, role: "WORKSHOP" });
    for (const name of NAMES) expect(control(html, name)).toContain("disabled");
    expect(html).not.toContain('data-action="save"');
  });

  it("tạo mới: POST, chưa có ô trạng thái (API tạo ở Nháp)", async () => {
    const html = await render(FORM, { role: "OWNER" });
    expect(html).toContain('data-api-path="/site-pages"');
    expect(html).toContain('data-method="POST"');
    expect(control(html, "status")).toBe("");
  });
});

describe("_PageList", () => {
  const query = { q: "", status: "", page: 1, pageSize: 50 };

  it("hiện tiêu đề, slug, trạng thái, giờ cập nhật; OWNER có nút thêm", async () => {
    const html = await render(LIST, { rows: [page], total: 1, query, role: "OWNER" });
    for (const text of ["Câu chuyện", "cau-chuyen", "Đã đăng", "29/11/2026 01:05"]) {
      expect(html).toContain(text);
    }
    expect(html).toContain('href="/quan-ly/trang-tinh/7"');
    expect(html).toContain('href="/quan-ly/trang-tinh/moi"');
  });

  it("WORKSHOP không có nút thêm", async () => {
    const html = await render(LIST, { rows: [], total: 0, query, role: "WORKSHOP" });
    expect(html).not.toContain("/quan-ly/trang-tinh/moi");
    expect(html).toContain("Không có trang nào khớp.");
  });
});
