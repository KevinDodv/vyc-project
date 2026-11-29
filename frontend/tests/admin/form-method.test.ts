// Form ghi dữ liệu dưới /quan-ly phải là method="post": gửi trước khi script tải xong thì trình duyệt
// mặc định dùng GET và đưa dữ liệu (tên, số điện thoại, toạ độ, giá) lên URL.
// Render bằng Astro Container API, cùng cách với components/admin/catalog/render.test.ts.

import { getViteConfig } from "astro/config";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createViteServer } from "vitest/node";

let server: Awaited<ReturnType<typeof createViteServer>>;
let container: AstroContainer;

type Props = Record<string, unknown>;

async function render(path: string, props: Props = {}, url?: string): Promise<string> {
  const mod = await server.ssrLoadModule(path);
  return container.renderToString(mod.default, {
    props,
    request: url ? new Request(`http://localhost${url}`) : undefined,
  });
}

/** Lấy thẻ mở của form mang thuộc tính `marker`, để form GET cùng trang không làm test xanh nhầm. */
function formTag(html: string, marker: string): string {
  const tag = html.match(/<form[^>]*>/g)?.find((t) => t.includes(marker));
  if (!tag) throw new Error(`Không thấy <form ${marker}>`);
  return tag;
}

const settings = {
  scan_warning_threshold: 5,
  price_deviation_pct: 10,
  retain_default_months: 12,
  label_size: { width_mm: 50, height_mm: 30 },
  print_format: "A5",
};

const FORMS: ReadonlyArray<{ path: string; marker: string; props: Props; url?: string }> = [
  {
    path: "/src/pages/quan-ly/nguoi-ban/_SupplierForm.astro",
    marker: "data-supplier-form",
    props: { mode: "create", role: "OWNER", areas: [], activePlots: 0 },
  },
  {
    path: "/src/pages/quan-ly/nguoi-ban/_PlotForm.astro",
    marker: "data-plot-form",
    props: { supplierId: 1, prefix: "plot-new", villages: [], closeId: "close" },
  },
  {
    path: "/src/pages/quan-ly/san-pham/_ProductForm.astro",
    marker: "data-product-form",
    props: { goodsTypes: [], recipes: [] },
  },
  {
    path: "/src/pages/quan-ly/cong-thuc/_RecipeForm.astro",
    marker: "data-recipe-form",
    props: { recipe: null, ingredients: [], role: "OWNER" },
  },
  {
    path: "/src/pages/quan-ly/cai-dat/index.astro",
    marker: "data-settings-form",
    props: {},
    url: "/quan-ly/cai-dat",
  },
  {
    path: "/src/lib/admin/catalog-ph1a/PriceGrid.astro",
    marker: "data-price-form",
    props: { items: [], history: [], date: "2026-01-01", today: "2026-01-01", role: "OWNER" },
  },
  {
    path: "/src/components/admin/catalog/CatalogForm.astro",
    marker: "data-catalog-form",
    props: { title: "Loại hàng", fields: [], role: "OWNER", apiPath: "/goods-types" },
  },
];

beforeAll(async () => {
  // Trang cài đặt tự gọi API khi render.
  vi.stubGlobal("fetch", async () => Response.json(settings));
  const config = await getViteConfig({})({ command: "serve", mode: "test" });
  server = await createViteServer({
    ...config,
    server: { middlewareMode: true },
    appType: "custom",
  });
  container = await AstroContainer.create();
}, 60000);

afterAll(async () => {
  vi.unstubAllGlobals();
  await server.close();
});

describe("form ghi dữ liệu dưới /quan-ly", () => {
  it.each(FORMS)('$marker có method="post"', async ({ path, marker, props, url }) => {
    expect(formTag(await render(path, props, url), marker)).toMatch(/<form[^>]*\smethod="post"/);
  });
});
