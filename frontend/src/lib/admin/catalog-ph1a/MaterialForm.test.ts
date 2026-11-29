// Render MaterialForm bằng Astro Container API, cùng cách với components/admin/catalog/render.test.ts.

import { getViteConfig } from "astro/config";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createViteServer } from "vitest/node";
import type { MaterialOut } from "./materials";

let server: Awaited<ReturnType<typeof createViteServer>>;
let container: AstroContainer;

const FORM = "/src/lib/admin/catalog-ph1a/MaterialForm.astro";
const DEACTIVATE_NOTE = "Không có nút Xóa: dùng «Ngừng dùng».";
const VIEW_ONLY_NOTE = "Chỉ chủ doanh nghiệp sửa được danh mục; bạn chỉ xem.";

const material: MaterialOut = {
  id: 3,
  code: "QUE-VO",
  name: "Quế vỏ",
  goods_type_id: 1,
  sort_order: 0,
  image_url: "",
  status: "ACTIVE",
  grades: [],
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
};

async function render(props: Record<string, unknown>): Promise<string> {
  const mod = await server.ssrLoadModule(FORM);
  return container.renderToString(mod.default, {
    props: {
      role: "OWNER",
      drafts: [],
      goodsTypes: [],
      apiPath: "/materials",
      redirect: "/quan-ly/nguyen-lieu",
      backHref: "/quan-ly/nguyen-lieu",
      title: "Nguyên liệu",
      ...props,
    },
  });
}

const editProps = (status: "ACTIVE" | "INACTIVE") => ({
  method: "PATCH",
  apiPath: "/materials/3",
  material: { ...material, status },
});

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

describe("MaterialForm", () => {
  it('có method="post" để gửi khi chưa chạy script không đưa dữ liệu lên URL', async () => {
    for (const props of [{}, editProps("ACTIVE")]) {
      expect(await render(props)).toMatch(/<form[^>]*\smethod="post"/);
    }
  });

  it("đang dùng: có nút «Ngừng dùng» và câu nhắc", async () => {
    const html = await render(editProps("ACTIVE"));
    expect(html).toContain('data-next-status="INACTIVE"');
    expect(html).toContain(DEACTIVATE_NOTE);
  });

  it("tạo mới hoặc đang ngừng dùng: không có câu nhắc «Ngừng dùng»", async () => {
    const created = await render({});
    expect(created).not.toContain('data-action="deactivate"');
    expect(created).not.toContain(DEACTIVATE_NOTE);

    const inactive = await render(editProps("INACTIVE"));
    expect(inactive).toContain('data-next-status="ACTIVE"');
    expect(inactive).not.toContain(DEACTIVATE_NOTE);
  });

  it("không phải chủ: chỉ có câu «bạn chỉ xem»", async () => {
    const html = await render({ ...editProps("ACTIVE"), role: "WORKSHOP" });
    expect(html).toContain(VIEW_ONLY_NOTE);
    expect(html).not.toContain(DEACTIVATE_NOTE);
  });
});
