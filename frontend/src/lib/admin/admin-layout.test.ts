// Thanh trên của Admin.astro: nhóm «Kho hàng» (6 màn GĐ1) đứng cạnh menu «Danh mục».

import { getViteConfig } from "astro/config";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createViteServer } from "vitest/node";
import { OPS_MENU } from "./menu";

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

const owner = { id: 1, username: "chu", full_name: "Đỗ Văn A", role: "OWNER" as const };
const workshop = { id: 2, username: "xuong", full_name: "Trần Thị B", role: "WORKSHOP" as const };

async function render(url: string, user?: App.Locals["user"]): Promise<string> {
  const mod = await server.ssrLoadModule("/src/layouts/Admin.astro");
  return container.renderToString(mod.default, {
    props: { title: "Thử" },
    locals: { user },
    request: new Request(`http://localhost${url}`),
  });
}

/** HTML của một nhóm menu, từ thẻ mở `<details>` đến thẻ đóng. */
function group(html: string, key: string): string {
  const found = html.match(/<details[\s\S]*?<\/details>/g) ?? [];
  return found.find((block) => block.includes(`data-menu="${key}"`)) ?? "";
}

const hrefs = (html: string) => [...html.matchAll(/href="([^"]+)"/g)].map((match) => match[1]);
const current = (html: string) =>
  [...html.matchAll(/<a href="([^"]+)"[^>]*aria-current="page"/g)].map((match) => match[1]);

describe("Admin layout: nhóm «Kho hàng»", () => {
  it.each([owner, workshop])("$role: đủ 6 link đúng thứ tự OPS_MENU", async (user) => {
    const ops = group(await render("/quan-ly", user), "ops");
    expect(ops).toContain("Kho hàng");
    expect(hrefs(ops)).toEqual(OPS_MENU.map((item) => item.href));
    for (const item of OPS_MENU) expect(ops).toContain(`>${item.label}</a>`);
  });

  it.each(OPS_MENU)("$href: đánh dấu đúng một mục, kể cả ở trang con", async ({ href }) => {
    for (const url of [href, `${href}/1`]) {
      const html = await render(url, owner);
      expect(current(html)).toEqual([href]);
      expect(group(html, "ops")).toMatch(/<summary[^>]*text-primary/);
      expect(group(html, "catalog")).not.toMatch(/<summary[^>]*text-primary/);
    }
  });

  it("ở màn Danh mục thì nhóm «Kho hàng» không sáng", async () => {
    const html = await render("/quan-ly/loai-hang", owner);
    expect(group(html, "ops")).not.toMatch(/<summary[^>]*text-primary/);
    expect(group(html, "catalog")).toMatch(/<summary[^>]*text-primary/);
    expect(current(html)).toEqual(["/quan-ly/loai-hang"]);
  });

  it("chưa đăng nhập: không có nhóm nào", async () => {
    const html = await render("/quan-ly/dang-nhap");
    expect(html).not.toContain("data-menu");
  });
});
