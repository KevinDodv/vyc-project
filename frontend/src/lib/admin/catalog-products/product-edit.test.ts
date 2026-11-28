// @vitest-environment happy-dom
import { getViteConfig } from "astro/config";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { describe, expect, it, vi } from "vitest";
import { createViteServer } from "vitest/node";
import { bindProductForm } from "./product-edit";

// Khung tối thiểu giống `_ProductForm.astro`: đủ trường bắt buộc và ô giá.
function mountForm(mode: "create" | "edit", price: string, initialPrice = "") {
  const fields = {
    sku: "Q100",
    name: "Tinh dầu quế",
    goods_type_id: "2",
    size_label: "10 ml",
    unit: "chai",
    slug: "tinh-dau-que",
  };
  document.body.innerHTML = `<form data-mode="${mode}" data-id="5">
    ${Object.entries(fields)
      .map(([name, v]) => `<input name="${name}" value="${v}" />`)
      .join("")}
    <input name="retail_price" type="text" inputmode="numeric" />
    <p data-error-for="retail_price" hidden></p>
  </form>`;
  const form = document.querySelector("form") as HTMLFormElement;
  if (mode === "edit") {
    form.dataset.initial = JSON.stringify({
      ...fields,
      recipe_code: "",
      shelf_life_months: "",
      requires_retention_sample: false,
      retail_price: initialPrice,
      featured_rank: "",
      serial_tracked: false,
      short_desc: "",
      story_md: "",
      usage_md: "",
      seo_title: "",
      seo_description: "",
      status: "",
      images: [],
      buy_links: [],
    });
  }
  const input = form.querySelector('[name="retail_price"]') as HTMLInputElement;
  input.value = price;
  const send = vi.fn(async (_mode: string, _path: string, _body: Record<string, unknown>) => ({
    id: 5,
  }));
  bindProductForm(form, { send }, () => {});
  const submit = () => form.dispatchEvent(new Event("submit", { cancelable: true }));
  return { input, send, submit };
}

describe("ô giá bán lẻ", () => {
  it.each(["1.250.000", "1250000", " 1 250 000 "])("gõ «%s» gửi số 1250000", (typed) => {
    const { send, submit } = mountForm("create", typed);
    submit();
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0]?.[2].retail_price).toBe(1250000);
  });

  it("xoá giá khi sửa thì gửi null", () => {
    const { send, submit } = mountForm("edit", "", "1250000");
    submit();
    expect(send.mock.calls[0]?.[2]).toEqual({ retail_price: null });
  });

  it("tạo mới để trống thì không gửi trường giá", () => {
    const { send, submit } = mountForm("create", "");
    submit();
    expect(send.mock.calls[0]?.[2]).not.toHaveProperty("retail_price");
  });

  it("giữ nguyên giá đang có (chỉ khác dấu chấm) thì không có gì để lưu", () => {
    const { send, submit } = mountForm("edit", "1.250.000", "1250000");
    submit();
    expect(send).not.toHaveBeenCalled();
  });

  it.each(["1,5", "-5", "12.50", "abc"])("gõ «%s» thì báo lỗi, không gửi", (typed) => {
    const { input, send, submit } = mountForm("create", typed);
    input.dispatchEvent(new Event("change"));
    submit();
    expect(send).not.toHaveBeenCalled();
    expect(input.value).toBe(typed);
    expect(input.getAttribute("aria-invalid")).toBe("true");
  });

  it("rời ô thì thêm chấm nghìn", () => {
    const { input } = mountForm("create", "1250000");
    input.dispatchEvent(new Event("change"));
    expect(input.value).toBe("1.250.000");
  });
});

// Render form thật bằng Astro Container API, cùng cách với components/admin/catalog/render.test.ts.
describe("_ProductForm.astro", () => {
  it("giá đang có hiện «1.250.000» trong ô chữ", async () => {
    const config = await getViteConfig({})({ command: "serve", mode: "test" });
    const server = await createViteServer({
      ...config,
      server: { middlewareMode: true },
      appType: "custom",
    });
    let html: string;
    try {
      const mod = await server.ssrLoadModule("/src/pages/quan-ly/san-pham/_ProductForm.astro");
      const container = await AstroContainer.create();
      const product = { id: 5, sku: "Q100", retail_price: 1250000, images: [], buy_links: [] };
      html = await container.renderToString(mod.default, {
        props: { product, goodsTypes: [], recipes: [] },
      });
    } finally {
      await server.close();
    }
    const tag = html.match(/<input[^>]*name="retail_price"[^>]*>/)?.[0] ?? "";
    document.body.innerHTML = tag;
    const input = document.querySelector<HTMLInputElement>("input");
    expect(input?.type).toBe("text");
    expect(input?.inputMode).toBe("numeric");
    expect(input?.value).toBe("1.250.000");
  }, 60000);
});
