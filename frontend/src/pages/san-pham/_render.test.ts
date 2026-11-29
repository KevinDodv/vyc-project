// Khối «sản phẩm khác» của trang /san-pham/<slug> (TK 8.2), dựng bằng Astro Container API.

import { getViteConfig } from "astro/config";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createViteServer } from "vitest/node";
import { product } from "../../lib/fixtures";

describe("trang san-pham/[slug].astro: sản phẩm khác", () => {
  let server: Awaited<ReturnType<typeof createViteServer>>;
  let container: AstroContainer;

  beforeAll(async () => {
    const config = await getViteConfig({})({ command: "serve", mode: "test" });
    server = await createViteServer({
      ...config,
      // Tắt websocket: test render khác chạy song song đã giữ cổng HMR mặc định.
      server: { middlewareMode: true, ws: false },
      appType: "custom",
    });
    container = await AstroContainer.create();
  }, 60000);

  afterAll(async () => {
    await server.close();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const rows = (...slugs: string[]) => slugs.map((slug) => product({ slug }));

  async function render(slug: string, list: () => Response, detail?: () => Response) {
    const fetchMock = vi.fn(async (request: Request) => {
      if (new URL(request.url).pathname === "/api/public/products") return list();
      return detail ? detail() : Response.json(product({ slug }));
    });
    vi.stubGlobal("fetch", fetchMock);
    const mod = await server.ssrLoadModule("/src/pages/san-pham/[slug].astro");
    const response = await container.renderToResponse(mod.default, {
      params: { slug },
      request: new Request(`http://localhost/san-pham/${slug}`),
      routeType: "page",
      partial: false,
    });
    const html = await response.text();
    const block = html.match(
      /<section[^>]*aria-labelledby="san-pham-khac"[\s\S]*?<\/section>/,
    )?.[0];
    const sent = fetchMock.mock.calls.map(([request]) => new URL(request.url));
    return { response, html, block, sent };
  }

  it("có sản phẩm: hiện tối đa 3, bỏ sản phẩm đang xem, ảnh lazy", async () => {
    const { response, block, sent } = await render("sp-2", () =>
      Response.json(rows("sp-1", "sp-2", "sp-3", "sp-4")),
    );
    expect(response.status).toBe(200);
    expect(sent[1]?.searchParams.get("limit")).toBe("4");
    const links = [...(block ?? "").matchAll(/href="(\/san-pham\/[^"]+)"/g)].map((m) => m[1]);
    expect(links).toEqual(["/san-pham/sp-1", "/san-pham/sp-3", "/san-pham/sp-4"]);
    expect(block?.match(/loading="lazy"/g)).toHaveLength(3);
    expect(block).not.toContain('loading="eager"');
  });

  it.each([
    ["danh sách rỗng", () => Response.json([])],
    ["chỉ có sản phẩm đang xem", () => Response.json(rows("sp-1"))],
    ["API lỗi 500", () => new Response("lỗi", { status: 500 })],
    ["API 429", () => new Response("chậm lại", { status: 429 })],
    [
      "mất mạng",
      () => {
        throw new TypeError("fetch failed");
      },
    ],
  ])("%s: ẩn khối, trang vẫn 200", async (_name, list) => {
    const { response, html, block } = await render("sp-1", list);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("public");
    expect(html).toContain("<h1");
    expect(block).toBeUndefined();
    expect(html).not.toContain("Sản phẩm khác");
  });

  it("không có sản phẩm (404): không gọi API danh sách", async () => {
    const { response, sent } = await render(
      "khong-co",
      () => Response.json(rows("sp-1")),
      () => new Response("", { status: 404 }),
    );
    expect(response.status).toBe(404);
    expect(sent).toHaveLength(1);
  });
});
