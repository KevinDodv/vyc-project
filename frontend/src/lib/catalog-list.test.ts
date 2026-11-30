import { getViteConfig } from "astro/config";
import { experimental_AstroContainer } from "astro/container";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createViteServer } from "vitest/node";
import {
  GOODS_TYPES,
  listHeading,
  listHref,
  listQuery,
  listTitle,
  MAX_PAGE,
  otherProducts,
  PAGE_SIZE,
  parseListParams,
  slicePage,
} from "./catalog-list";
import { product } from "./fixtures";

const rows = (n: number) => Array.from({ length: n }, (_, i) => product({ slug: `sp-${i + 1}` }));
const parse = (search: string) => parseListParams(new URLSearchParams(search));

describe("tham số và canonical", () => {
  it.each([
    ["", "/san-pham"],
    ["trang=1", "/san-pham"],
    ["trang=2", "/san-pham?trang=2"],
    ["loai=TINH_DAU", "/san-pham?loai=TINH_DAU"],
    ["trang=3&loai=TRA", "/san-pham?loai=TRA&trang=3"],
    ["utm_source=fb&gclid=x&trang=2&sort=gia", "/san-pham?trang=2"],
  ])("?%s ra %s", (search, href) => {
    expect(listHref(parse(search))).toBe(href);
  });

  it.each(["0", "-1", "1.5", "abc", "02", "2a", " 2", ""])("trang=%j sai dạng thì bỏ", (value) => {
    expect(parseListParams(new URLSearchParams({ trang: value })).page).toBe(1);
  });

  it.each(["", "a b", "../x", "_X", "A\u0000", "A".repeat(41)])(
    "loai=%j sai dạng thì bỏ",
    (value) => {
      expect(parseListParams(new URLSearchParams({ loai: value })).goodsType).toBeNull();
    },
  );

  it("tên mục theo loại hàng, mã lạ thì là «Sản phẩm»", () => {
    expect(listHeading("TUI_THOM")).toBe("Túi thơm");
    expect(listHeading("MA_LA")).toBe("Sản phẩm");
    expect(listHeading(null)).toBe("Sản phẩm");
  });

  it("h1: không lọc thì «Tất cả sản phẩm…», có lọc thì tên loại", () => {
    expect(listTitle(null)).toBe("Tất cả sản phẩm từ quế Văn Yên");
    expect(listTitle("TUI_THOM")).toBe("Túi thơm");
    expect(listTitle("MA_LA")).toBe("Sản phẩm");
  });
});

describe("tính trang", () => {
  it("xin dư một sản phẩm, offset theo bội của 24", () => {
    expect(listQuery(parse(""))).toEqual({ goods_type: undefined, limit: 25, offset: 0 });
    expect(listQuery(parse("trang=3&loai=BOT"))).toEqual({
      goods_type: "BOT",
      limit: 25,
      offset: 48,
    });
  });

  it("vượt trần offset của API thì null", () => {
    expect(listQuery({ goodsType: null, page: MAX_PAGE })?.offset).toBeLessThanOrEqual(10_000);
    expect(listQuery({ goodsType: null, page: MAX_PAGE + 1 })).toBeNull();
    expect(listQuery(parse(`trang=${"9".repeat(40)}`))).toBeNull();
  });

  it("đúng 24 sản phẩm: không có trang sau", () => {
    expect(slicePage(rows(PAGE_SIZE), 1)).toMatchObject({ prev: null, next: null });
  });

  it("dư sản phẩm thứ 25: hiện 24, có trang sau", () => {
    const out = slicePage(rows(PAGE_SIZE + 1), 2);
    expect(out?.products).toHaveLength(PAGE_SIZE);
    expect(out).toMatchObject({ prev: 1, next: 3 });
  });

  it("trang cuối cho phép không có trang sau", () => {
    expect(slicePage(rows(PAGE_SIZE + 1), MAX_PAGE)?.next).toBeNull();
  });

  it("trang 1 rỗng hợp lệ, trang sau rỗng thì null", () => {
    expect(slicePage([], 1)?.products).toEqual([]);
    expect(slicePage([], 2)).toBeNull();
  });

  it("tổng số chỉ biết khi cả danh sách vừa một trang", () => {
    expect(slicePage([], 1)?.total).toBe(0);
    expect(slicePage(rows(PAGE_SIZE), 1)?.total).toBe(PAGE_SIZE);
    expect(slicePage(rows(PAGE_SIZE + 1), 1)?.total).toBeNull();
    expect(slicePage(rows(2), 2)?.total).toBeNull();
  });

  it("sản phẩm khác: bỏ sản phẩm đang xem, cắt còn 3", () => {
    expect(otherProducts(rows(4), "sp-2").map((p) => p.slug)).toEqual(["sp-1", "sp-3", "sp-4"]);
    expect(otherProducts(rows(4), "khong-co")).toHaveLength(3);
    expect(otherProducts(rows(1), "sp-1")).toEqual([]);
  });
});

describe("trang san-pham/index.astro", () => {
  let server: Awaited<ReturnType<typeof createViteServer>>;
  let container: experimental_AstroContainer;

  beforeAll(async () => {
    const config = await getViteConfig({})({ command: "serve", mode: "test" });
    server = await createViteServer({
      ...config,
      // Tắt websocket: test render khác chạy song song đã giữ cổng HMR mặc định.
      server: { middlewareMode: true, ws: false },
      appType: "custom",
    });
    container = await experimental_AstroContainer.create();
    const notFound = await server.ssrLoadModule("/src/pages/404.astro");
    container.insertPageRoute("/404", notFound.default);
  }, 60000);

  afterAll(async () => {
    await server.close();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  async function render(search: string, respond: () => Response) {
    const fetchMock = vi.fn(async (_request: Request) => respond());
    vi.stubGlobal("fetch", fetchMock);
    const mod = await server.ssrLoadModule("/src/pages/san-pham/index.astro");
    const response = await container.renderToResponse(mod.default, {
      request: new Request(`http://localhost/san-pham${search}`),
      routeType: "page",
      partial: false,
    });
    const sent = fetchMock.mock.calls[0]?.[0].url;
    return {
      response,
      html: await response.text(),
      fetchMock,
      sent: sent ? new URL(sent) : null,
    };
  }

  it("trang 2 có lọc: gọi đúng limit/offset, link trước sau là thẻ a, cache public", async () => {
    const { response, html, sent } = await render("?loai=TINH_DAU&trang=2&utm_source=fb", () =>
      Response.json(rows(PAGE_SIZE + 1)),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("public");
    expect(sent?.searchParams.get("goods_type")).toBe("TINH_DAU");
    expect(sent?.searchParams.get("limit")).toBe("25");
    expect(sent?.searchParams.get("offset")).toBe("24");
    expect(html).toContain('href="/san-pham/sp-24"');
    expect(html).not.toContain('href="/san-pham/sp-25"');
    expect(html).toMatch(/<a href="\/san-pham\?loai=TINH_DAU"[^>]*rel="prev"/);
    expect(html).toMatch(/<a href="\/san-pham\?loai=TINH_DAU&amp;trang=3"[^>]*rel="next"/);
    expect(html).toContain("BreadcrumbList");
    expect(html).not.toMatch(/\d+ sản phẩm</);
    expect(html).not.toContain('name="robots"');
  });

  it("một trang: có dòng đếm, không có thanh phân trang", async () => {
    const { html } = await render("", () => Response.json(rows(2)));
    expect(html).toMatch(/<p[^>]*>2 sản phẩm<\/p>/);
    expect(html).toMatch(/rel="canonical" href="https?:\/\/[^"/]+\/san-pham"/);
    expect(html).not.toContain('aria-label="Phân trang"');
  });

  it("bộ lọc là link đủ loại hàng, đánh dấu loại đang chọn, có đích #tat-ca", async () => {
    const { html } = await render("?loai=TUI_THOM", () => Response.json(rows(1)));
    const nav = html.match(/<nav[^>]*aria-label="Lọc theo loại hàng"[\s\S]*?<\/nav>/)?.[0] ?? "";
    const hrefs = [...nav.matchAll(/<a[^>]*href="([^"]+)"/g)].map((m) => m[1]);
    expect(hrefs).toEqual(["/san-pham", ...GOODS_TYPES.map((t) => `/san-pham?loai=${t.code}`)]);
    expect(nav.match(/aria-current="true"/g)).toHaveLength(1);
    expect(nav).toMatch(/href="\/san-pham\?loai=TUI_THOM"[^>]*aria-current="true"/);
    expect(html).toMatch(/<h1[^>]*>\s*Túi thơm\s*<\/h1>/);
    expect(html).toMatch(/<section[^>]*id="tat-ca"/);
  });

  it("trang vượt số lượng: 404", async () => {
    const { response } = await render("?trang=9", () => Response.json([]));
    expect(response.status).toBe(404);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });

  it("trang vượt trần offset: 404, không gọi API", async () => {
    const { response, fetchMock } = await render(`?trang=${MAX_PAGE + 1}`, () => Response.json([]));
    expect(response.status).toBe(404);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("chưa có sản phẩm: 200, vẫn cho lập chỉ mục", async () => {
    const { response, html } = await render("", () => Response.json([]));
    expect(response.status).toBe(200);
    expect(html).toContain("Sản phẩm đang được cập nhật.");
    expect(html).not.toContain("0 sản phẩm");
    expect(html).not.toContain('name="robots"');
  });

  it("loại không có hàng: noindex", async () => {
    const { html } = await render("?loai=MA_LA", () => Response.json([]));
    expect(html).toContain("Chưa có sản phẩm thuộc loại này.");
    expect(html).toContain('content="noindex, nofollow"');
  });

  it("API lỗi: 503, không cache, noindex", async () => {
    const { response, html } = await render("", () => new Response("lỗi", { status: 500 }));
    expect(response.status).toBe(503);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("retry-after")).toBe("30");
    expect(html).toContain("Tạm thời chưa xem được trang này");
    expect(html).toContain('content="noindex, nofollow"');
  });
});
