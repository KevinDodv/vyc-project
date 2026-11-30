// Đầu trang (dac-ta-giao-dien.md mục d, E2, E3), dựng bằng Astro Container API.
import { getViteConfig } from "astro/config";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createViteServer } from "vitest/node";

describe("Header.astro", () => {
  let server: Awaited<ReturnType<typeof createViteServer>>;
  let render: (path: string) => Promise<string>;
  let html: string;

  beforeAll(async () => {
    const config = await getViteConfig({})({ command: "serve", mode: "test" });
    server = await createViteServer({
      ...config,
      // Tắt websocket: test render khác chạy song song đã giữ cổng HMR mặc định.
      server: { middlewareMode: true, ws: false },
      appType: "custom",
    });
    const container = await AstroContainer.create();
    const mod = await server.ssrLoadModule("/src/components/site/Header.astro");
    render = (path) =>
      container.renderToString(mod.default, { request: new Request(`http://localhost${path}`) });
    html = await render("/");
  }, 60000);

  afterAll(async () => {
    await server.close();
  });

  const links = (fragment: string) =>
    [...fragment.matchAll(/<a[^>]*href="([^"]*)"[^>]*>\s*([^<]*?)\s*<\/a>/g)].map((m) => [
      m[2],
      m[1],
    ]);
  const nav = (page: string) =>
    page.match(/<nav[^>]*aria-label="Menu chính"[^>]*>([\s\S]*?)<\/nav>/)?.[1] ?? "";
  const currents = (page: string) =>
    [...page.matchAll(/<a[^>]*href="([^"]*)"[^>]*aria-current="([^"]*)"/g)].map((m) => [
      m[1],
      m[2],
    ]);
  const buyLinks = (page: string) =>
    [...page.matchAll(/<a href="([^"]*)" class="([^"]*)"[^>]*>\s*Mua ngay\s*<\/a>/g)].map((m) => ({
      href: m[1],
      classes: (m[2] ?? "").replace(/&#38;|&amp;/g, "&").split(" "),
    }));

  it("một menu duy nhất: đủ 6 mục, đúng href và thứ tự (E2)", () => {
    expect(html.match(/<nav/g)).toHaveLength(1);
    expect(links(nav(html))).toEqual([
      ["Trang chủ", "/"],
      ["Sản phẩm", "/san-pham"],
      ["Câu chuyện", "/cau-chuyen"],
      ["Vùng quế", "/vung-que-van-yen"],
      ["Quà tặng", "/#qua-tang"],
      ["Truy xuất", "/truy-xuat"],
    ]);
  });

  it("điện thoại: dải menu cuộn ngang, mờ ở mép phải, không <details>, không script (E3)", () => {
    const tag = html.match(/<nav[^>]*>/)?.[0] ?? "";
    expect(tag).toContain("overflow-x-auto");
    expect(tag).toContain("mask-image:linear-gradient");
    // Đi bằng bàn phím thì bỏ lớp mờ để mục đang focus không bị che.
    expect(tag).toContain("focus-within:[mask-image:none]");
    expect(html).not.toContain("<details");
    expect(html).not.toContain("<script");
  });

  it("link bỏ qua tới #main đứng đầu, chỉ hiện khi focus", () => {
    const first = html.match(/<a[^>]*>/)?.[0] ?? "";
    expect(first).toContain('href="#main"');
    expect(first).toContain("sr-only");
    expect(first).toContain("focus:not-sr-only");
  });

  it("logo có dấu vòng xoáy, về trang chủ; dòng phụ ẩn dưới 721px và không xuống dòng", () => {
    expect(html).toMatch(/<a href="\/"[^>]*>\s*<svg[^>]*aria-hidden="true"/);
    const sub = html.match(/<span class="([^"]*)"[^>]*>\s*Hương quế bản địa · Yên Bái/)?.[1] ?? "";
    expect(sub.split(" ")).toEqual(
      expect.arrayContaining(["hidden", "md:block", "whitespace-nowrap"]),
    );
  });

  it.each([
    ["/", [["/", "page"]]],
    ["/san-pham?loai=TINH_DAU", [["/san-pham", "page"]]],
    ["/san-pham/tinh-dau-que", [["/san-pham", "true"]]],
    ["/vung-que-van-yen/", [["/vung-que-van-yen", "page"]]],
    ["/lien-he", []],
  ])("%s: aria-current đúng mục", async (path, expected) => {
    expect(currents(await render(path))).toEqual(expected);
  });

  it.each(["/", "/cau-chuyen", "/truy-xuat"])(
    "%s: một nút «Mua ngay» về /san-pham",
    async (path) => {
      expect(buyLinks(await render(path)).map((l) => l.href)).toEqual(["/san-pham"]);
    },
  );

  it.each([
    ["/san-pham", "tat-ca"],
    ["/san-pham/tinh-dau-que", "mua"],
  ])("%s: nhảy tới #%s khi trang có phần tử đó, chỉ một nút hiện", async (path, id) => {
    const [fallback, jump, ...rest] = buyLinks(await render(path));
    expect(rest).toEqual([]);
    expect(fallback?.href).toBe("/san-pham");
    expect(fallback?.classes).toContain(`[body:has(#${id})_&]:hidden`);
    expect(jump?.href).toBe(`#${id}`);
    expect(jump?.classes).toEqual(
      expect.arrayContaining(["hidden", `[body:has(#${id})_&]:inline-flex`]),
    );
  });
});
