// Trang chủ: đủ khối đúng thứ tự, thẻ «Sắp ra mắt», giới hạn 8 thẻ, dải trượt, form truy xuất,
// nút Zalo (dựng bằng Astro Container API).

import { getViteConfig } from "astro/config";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createViteServer } from "vitest/node";
import { carouselState, initCarousels, keyDirection, scrollStep } from "../../../lib/carousel";
import { product } from "../../../lib/fixtures";
import { findComingSoon, HOME_LIMIT, mergeFeatured } from "../../../lib/products";
import { zaloHref } from "./zalo";

describe("zaloHref", () => {
  it.each(["0900000000", "0900 000 000", "090.000.0000", "+84 900 000 000", "84900000000"])(
    "dựng link từ %j",
    (phone) => {
      expect(zaloHref(phone)).toBe("https://zalo.me/0900000000?utm_source=website");
    },
  );

  it.each(["", "[SĐT giữ chỗ]", "[SĐT 0900000000]", "090000", "1900 1234", "09000000000000"])(
    "không dựng link từ %j",
    (phone) => {
      expect(zaloHref(phone)).toBeNull();
    },
  );
});

describe("HOME_LIMIT", () => {
  const list = (count: number, prefix: string) =>
    Array.from({ length: count }, (_, i) => product({ slug: `${prefix}-${i + 1}` }));

  it("là 8, gộp hai nhóm cắt còn 8", () => {
    expect(HOME_LIMIT).toBe(8);
    expect(mergeFeatured(list(5, "nb"), list(8, "moi")).map((p) => p.slug)).toEqual([
      "nb-1",
      "nb-2",
      "nb-3",
      "nb-4",
      "nb-5",
      "moi-1",
      "moi-2",
      "moi-3",
    ]);
  });
});

describe("findComingSoon", () => {
  const names = async (states: Record<string, boolean | null>) => {
    const { items, failed } = await findComingSoon(async (code) => states[code] ?? null);
    return { names: items.map((i) => i.name), failed };
  };

  it.each([
    [{ TRA: false, BOT: false }, ["Trà quế", "Bột quế"]],
    [{ TRA: true, BOT: false }, ["Bột quế"]],
    [{ TRA: false, BOT: true }, ["Trà quế"]],
    [{ TRA: true, BOT: true }, []],
  ])("loại đã có sản phẩm đăng thì ẩn thẻ: %j", async (states, expected) => {
    expect(await names(states)).toEqual({ names: expected, failed: false });
  });

  it("không hỏi được loại nào thì ẩn thẻ đó và báo lỗi", async () => {
    expect(await names({ TRA: null, BOT: false })).toEqual({ names: ["Bột quế"], failed: true });
  });
});

describe("dải trượt", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("trạng thái nút theo vị trí cuộn", () => {
    const at = (scrollLeft: number, scrollWidth = 2000) =>
      carouselState({ scrollLeft, scrollWidth, clientWidth: 1000 });
    expect(at(0)).toEqual({ scrollable: true, atStart: true, atEnd: false });
    expect(at(500)).toEqual({ scrollable: true, atStart: false, atEnd: false });
    expect(at(1000)).toEqual({ scrollable: true, atStart: false, atEnd: true });
    expect(at(0, 1001).scrollable).toBe(false);
  });

  it("phím mũi tên trái, phải; kèm phím bổ trợ hoặc phím khác thì để trình duyệt xử lý", () => {
    const key = (name: string, altKey = false) =>
      keyDirection({ key: name, altKey, ctrlKey: false, metaKey: false, shiftKey: false });
    expect(key("ArrowLeft")).toBe(-1);
    expect(key("ArrowRight")).toBe(1);
    expect(key("ArrowDown")).toBe(0);
    expect(key("Tab")).toBe(0);
    expect(key("ArrowLeft", true)).toBe(0);
    expect(scrollStep(1000, -1)).toBe(-900);
  });

  it("gắn phím và nút: cuộn đúng chiều, chặn cuộn mặc định, khóa nút ở đầu dải", () => {
    const fake = () => {
      const on: Record<string, (e?: unknown) => void> = {};
      return {
        on,
        hidden: true,
        disabled: false,
        addEventListener: (type: string, fn: (e?: unknown) => void) => {
          on[type] = fn;
        },
      };
    };
    const scrollBy = vi.fn();
    const metrics = { scrollLeft: 0, scrollWidth: 2000, clientWidth: 1000 };
    const track = Object.assign(fake(), metrics, { scrollBy, focus: vi.fn(), dataset: {} });
    const prev = fake();
    const next = fake();
    const parts: Record<string, unknown> = {
      "[data-track]": track,
      "[data-prev]": prev,
      "[data-next]": next,
    };
    const root = { querySelectorAll: () => [{ querySelector: (q: string) => parts[q] }] };
    vi.stubGlobal("window", { addEventListener: vi.fn() });
    vi.stubGlobal("document", { activeElement: null });

    initCarousels(root as unknown as ParentNode);
    expect([prev.hidden, next.hidden]).toEqual([false, false]);
    expect([prev.disabled, next.disabled]).toEqual([true, false]);

    const preventDefault = vi.fn();
    track.on.keydown?.({ key: "ArrowRight", preventDefault });
    expect(scrollBy).toHaveBeenLastCalledWith({ left: 900 });
    track.on.keydown?.({ key: "ArrowLeft", preventDefault });
    expect(scrollBy).toHaveBeenLastCalledWith({ left: -900 });
    track.on.keydown?.({ key: "Tab", preventDefault });
    expect(preventDefault).toHaveBeenCalledTimes(2);
    next.on.click?.();
    expect(scrollBy).toHaveBeenCalledTimes(3);
  });
});

describe("render trang chủ", () => {
  let server: Awaited<ReturnType<typeof createViteServer>>;
  let container: AstroContainer;
  let business: { phone: string };
  let realPhone: string;

  beforeAll(async () => {
    const config = await getViteConfig({})({ command: "serve", mode: "test" });
    server = await createViteServer({
      ...config,
      // DEV tắt như bản build, để TRACE_DEMO quyết định tra cứu mở hay đóng.
      define: { ...config.define, "import.meta.env.DEV": "false" },
      // Tắt websocket: test render khác chạy song song đã giữ cổng HMR mặc định.
      server: { middlewareMode: true, ws: false },
      appType: "custom",
    });
    container = await AstroContainer.create();
    // Cùng một module mà trang đang import qua vite server.
    business = (await server.ssrLoadModule("/src/lib/business.ts")).BUSINESS;
    realPhone = business.phone;
  }, 60000);

  afterAll(async () => {
    await server.close();
  });

  beforeEach(() => {
    vi.stubEnv("TRACE_DEMO", "1");
  });

  afterEach(() => {
    business.phone = realPhone;
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  const rows = (count: number) =>
    Array.from({ length: count }, (_, i) => product({ slug: `sp-${i + 1}` }));
  const ok = (count: number) => () => Response.json(rows(count));
  const broken = () => new Response("lỗi", { status: 500 });

  /** `featured` trả cho lời gọi nhóm nổi bật, `recent` cho lời gọi bù, `byType` cho lời hỏi «loại này
   *  đã có sản phẩm đăng chưa» (mặc định: rồi, nên không hiện thẻ «Sắp ra mắt»). */
  async function render(
    featured: () => Response,
    recent: () => Response = featured,
    byType: (code: string) => Response = () => Response.json(rows(1)),
  ) {
    const fetchMock = vi.fn(async (request: Request) => {
      const query = new URL(request.url).searchParams;
      const code = query.get("goods_type");
      if (code) return byType(code);
      return query.has("featured") ? featured() : recent();
    });
    vi.stubGlobal("fetch", fetchMock);
    const mod = await server.ssrLoadModule("/src/pages/index.astro");
    const response = await container.renderToResponse(mod.default, {
      request: new Request("http://localhost/"),
      routeType: "page",
      partial: false,
    });
    const html = await response.text();
    // Chỉ xét phần <main>: Header và Footer có link và chữ trùng với trang chủ.
    const main = html.slice(html.indexOf("<main"), html.indexOf("</main>"));
    const sent = fetchMock.mock.calls.map(([r]) => new URL(r.url).searchParams.toString());
    return { response, main, sent };
  }

  /** Mỗi thẻ sản phẩm hoặc thẻ «Sắp ra mắt» là một <article>. */
  const cards = (html: string) => html.match(/<article[\s\S]*?<\/article>/g) ?? [];

  const section = (main: string, labelledBy: string) =>
    main.match(
      new RegExp(`<section[^>]*aria-labelledby="${labelledBy}"[\\s\\S]*?</section>`),
    )?.[0] ?? "";

  it("<main> tràn ngang: không bọc khung chung", async () => {
    const { main } = await render(ok(1));
    expect(main.slice(0, main.indexOf(">"))).not.toContain("max-w-6xl");
  });

  it("đủ 7 khối đúng thứ tự, một h1, mỗi khối sau hero một h2", async () => {
    const { response, main } = await render(ok(6));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("public");
    const blocks = [...main.matchAll(/<section[^>]*aria-labelledby="([^"]+)"/g)].map(
      (m) => m[1] as string,
    );
    expect(blocks).toEqual([
      "hero-tieu-de",
      "cam-ket-tieu-de",
      "san-pham-tieu-de",
      "hanh-trinh-tieu-de",
      "vung-que-tieu-de",
      "qua-tang-tieu-de",
      "truy-xuat-tieu-de",
    ]);
    expect(main.match(/<h1[\s>]/g)).toHaveLength(1);
    expect(main).toMatch(/<h1[^>]*id="hero-tieu-de"/);
    for (const id of blocks.slice(1)) {
      expect(section(main, id).match(/<h2[\s>]/g)).toHaveLength(1);
      expect(main).toMatch(new RegExp(`<h2[^>]*id="${id}"`));
    }
    // Đích của các link neo trên trang và ở header.
    for (const id of ["san-pham", "hanh-trinh", "vung-que", "qua-tang", "truy-xuat"]) {
      expect(main).toMatch(new RegExp(`<section[^>]*id="${id}"`));
    }
  });

  it("hero, hành trình 4 bước, 9 xã", async () => {
    const { main } = await render(ok(6));
    const hero = section(main, "hero-tieu-de");
    expect(hero).toContain("Từ những đồi quế Văn Yên");
    expect(hero).toMatch(/<em[^>]*>gói trọn<\/em>/);
    expect(hero).toContain('href="#san-pham"');
    expect(hero).toContain('href="#truy-xuat"');
    expect(hero).toMatch(/<div[^>]*class="ph [^"]*"[^>]*aria-hidden="true"/);
    const journey = section(main, "hanh-trinh-tieu-de");
    expect(journey.match(/<ol[\s>]/g)).toHaveLength(1);
    expect(journey.match(/<li[\s>]/g)).toHaveLength(4);
    // Khối hành trình không có ảnh; vùng quế có ảnh chờ.
    expect(journey).not.toMatch(/class="ph[ "]/);
    const region = section(main, "vung-que-tieu-de");
    expect(region.match(/<li[\s>]/g)).toHaveLength(9);
    expect(region).toContain("Phong Dụ Thượng");
    expect(region).toContain("01/07/2025");
    expect(region).toMatch(/class="ph aspect-4\/3"/);
  });

  it("khối sản phẩm: thẻ có tên, mô tả, giá, quy cách; dòng cuối có số lượng và link", async () => {
    const { main } = await render(ok(6));
    const block = section(main, "san-pham-tieu-de");
    expect(block.match(/<article[\s>]/g)).toHaveLength(6);
    expect(block).toContain('href="/san-pham/sp-1"');
    expect(block).toContain("Tinh dầu quế nguyên chất.");
    expect(block).toContain("120.000");
    expect(block).toContain("10 ml");
    expect(block).toContain("6 sản phẩm tiêu biểu");
    expect(block).toContain('href="/san-pham"');
    expect(block).not.toContain("Sắp ra mắt");
  });

  it("nổi bật dưới 8: bù bằng sản phẩm mới, đếm theo số thẻ đang hiện", async () => {
    const { response, main, sent } = await render(ok(1), ok(3));
    expect(sent).toEqual([
      "featured=1&limit=8",
      "limit=8",
      "goods_type=TRA&limit=1",
      "goods_type=BOT&limit=1",
    ]);
    expect(response.headers.get("cache-control")).toContain("public");
    expect(main).toContain("3 sản phẩm tiêu biểu");
  });

  it("đủ 8 nổi bật thì không gọi bù", async () => {
    const { main, sent } = await render(ok(8));
    expect(sent).not.toContain("limit=8");
    expect(cards(main)).toHaveLength(8);
    expect(main).toContain("8 sản phẩm tiêu biểu");
  });

  it("gộp quá 8 thì chỉ hiện 8", async () => {
    const more = () =>
      Response.json(Array.from({ length: 8 }, (_, i) => product({ slug: `moi-${i}` })));
    const { main } = await render(ok(2), more);
    expect(cards(main)).toHaveLength(8);
    expect(main).toContain("8 sản phẩm tiêu biểu");
  });

  it("dải trượt: vùng cuộn focus được và có tên, hai nút ẩn tới khi có JS", async () => {
    const { main } = await render(ok(6));
    const block = section(main, "san-pham-tieu-de");
    const track = block.match(/<div[^>]*data-track[^>]*>/)?.[0] ?? "";
    expect(track).toContain('tabindex="0"');
    expect(track).toContain('role="region"');
    expect(track).toMatch(/aria-label="[^"]+"/);
    for (const attr of ["data-prev", "data-next"]) {
      const button = block.match(new RegExp(`<button[^>]*${attr}[^>]*>`))?.[0] ?? "";
      expect(button).toMatch(/aria-label="[^"]+"/);
      expect(button).toMatch(/\shidden[\s>=]/);
    }
  });

  it("chưa có Trà, Bột: hai thẻ «Sắp ra mắt» sau sản phẩm thật, không link, không đếm", async () => {
    const { main } = await render(ok(8), ok(8), ok(0));
    const block = section(main, "san-pham-tieu-de");
    const all = cards(block);
    expect(all).toHaveLength(10);
    const soon = all.slice(8);
    expect(soon[0]).toContain("Trà quế");
    expect(soon[1]).toContain("Bột quế");
    for (const card of soon) {
      expect(card).toContain("Sắp ra mắt");
      expect(card).not.toContain("<a ");
      expect(card).not.toContain("hover:");
    }
    expect(block).not.toContain("Nhận tin khi mở bán");
    expect(block).toContain("8 sản phẩm tiêu biểu");
  });

  it("đã đăng sản phẩm Trà: chỉ còn thẻ Bột", async () => {
    const { main } = await render(ok(2), ok(2), (code) =>
      Response.json(code === "TRA" ? rows(1) : []),
    );
    expect(main).not.toContain("Trà quế");
    expect(main).toContain("Bột quế");
  });

  it("hỏi loại hàng bị lỗi: vẫn 200, ẩn thẻ «Sắp ra mắt», không cho cache", async () => {
    const { response, main } = await render(ok(2), ok(2), broken);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(main).not.toContain("Sắp ra mắt");
    expect(main).toContain('href="/san-pham/sp-1"');
  });

  it("lời gọi bù lỗi: vẫn 200 với sản phẩm nổi bật, không cho cache", async () => {
    const { response, main } = await render(ok(1), broken);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(main).toContain('href="/san-pham/sp-1"');
  });

  it("chưa có sản phẩm: báo đang cập nhật, không đếm, vẫn có link danh sách", async () => {
    const { response, main } = await render(ok(0), ok(0), ok(0));
    expect(response.status).toBe(200);
    expect(main).not.toContain("data-track");
    expect(main).not.toContain("Sắp ra mắt");
    expect(main).toContain("Sản phẩm đang được cập nhật.");
    expect(main).not.toContain("sản phẩm tiêu biểu</p>");
    expect(main).toContain('href="/san-pham"');
  });

  it("API sản phẩm lỗi, không có gì để hiện: 503, không dựng các khối", async () => {
    const { response, main } = await render(broken);
    expect(response.status).toBe(503);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("retry-after")).toBe("30");
    expect(main).toContain("Tạm thời chưa xem được trang này");
    expect(main).not.toContain("hero-tieu-de");
  });

  it("form truy xuất gửi GET tới /truy-xuat, ô name=ma có nhãn và gợi ý", async () => {
    const { main } = await render(ok(1));
    const block = section(main, "truy-xuat-tieu-de");
    expect(block).toMatch(/<form[^>]*method="get"[^>]*action="\/truy-xuat"/);
    expect(block).toMatch(/<input[^>]*id="ma"[^>]*name="ma"/);
    expect(block).toMatch(/<label[^>]*for="ma"/);
    expect(block).toMatch(/<input[^>]*maxlength="40"/);
    expect(block).toContain('placeholder="VD: K7Q2-MX9P-AT"');
    expect(block).toContain("mã 10 ký tự in dưới QR");
    expect(block).not.toContain("Tra cứu sắp mở");
  });

  it("tra cứu đang tắt: thay form bằng dòng «Tra cứu sắp mở»", async () => {
    vi.stubEnv("TRACE_DEMO", "");
    const { main } = await render(ok(1));
    const block = section(main, "truy-xuat-tieu-de");
    expect(block).toContain("Tra cứu sắp mở.");
    expect(block).not.toMatch(/<(form|input|button)[\s>]/);
  });

  it("số còn giữ chỗ: không có nút Zalo, không có link zalo.me", async () => {
    business.phone = "[SĐT giữ chỗ]";
    const { main } = await render(ok(1));
    expect(main).not.toContain("Nhận báo giá qua Zalo");
    expect(main).not.toContain("zalo.me");
  });

  it("có số thật: hiện nút Zalo đúng link", async () => {
    business.phone = "0900 000 000";
    const { main } = await render(ok(1));
    const block = section(main, "qua-tang-tieu-de");
    expect(block).toContain("Nhận báo giá qua Zalo");
    expect(block).toContain('href="https://zalo.me/0900000000?utm_source=website"');
    expect(block).toContain('data-channel="zalo"');
    expect(block).toContain('rel="noopener noreferrer"');
  });
});
