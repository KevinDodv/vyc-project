// /feed/google-merchant.xml: escape XML, bỏ sản phẩm thiếu dữ liệu, đọc hết theo offset.
import { Window } from "happy-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "../pages/feed/google-merchant.xml";
import { buildMerchantFeed, MAX_PRODUCT_PAGES } from "./feed";
import type { PublicProductOut } from "./seo";
import { absoluteUrl } from "./url";

const ORIGIN = "https://quevanyen.example"; // khớp tests/stubs/astro-env-server.ts

const IMAGE = {
  url: "/media/img/ab/abc-1200.webp",
  alt: "Quế ống",
  key: "ab/abc",
  w: 1200,
  h: 900,
  widths: [400, 1200],
};

function product(over: Partial<PublicProductOut> = {}): PublicProductOut {
  return {
    slug: "que-ong",
    sku: "QO-500",
    name: "Quế ống",
    spec: "Gói 500 g",
    unit: "gói",
    goods_type_name: null,
    retail_price: 120000,
    availability: "in_stock",
    short_description: "Quế ống Văn Yên.",
    story_html: null,
    usage_html: null,
    images: [IMAGE],
    og_image: "/media/img/ab/abc-og.jpg",
    buy_links: [],
    seo_title: null,
    seo_description: null,
    updated_at: "2026-11-20T02:00:00Z",
    origin: null,
    ...over,
  };
}

const many = (count: number) =>
  Array.from({ length: count }, (_, i) => product({ slug: `sp-${i}`, sku: `SKU-${i}` }));

const values = (xml: string, tag: string) =>
  [...xml.matchAll(new RegExp(`<${tag}>(.*?)</${tag}>`, "g"))].map((m) => m[1] ?? "");

let warn: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  warn = vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("buildMerchantFeed", () => {
  it("RSS 2.0 có namespace g và đủ trường của một sản phẩm", () => {
    const xml = buildMerchantFeed([product()], absoluteUrl);
    expect(xml).toContain('<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">');
    const item = xml.slice(xml.indexOf("<item>"), xml.indexOf("</item>"));
    expect(item.split("\n").slice(1, -1)).toEqual(
      [
        "<g:id>QO-500</g:id>",
        "<g:title>Quế ống Gói 500 g</g:title>",
        "<g:description>Quế ống Văn Yên.</g:description>",
        `<g:link>${ORIGIN}/san-pham/que-ong</g:link>`,
        `<g:image_link>${ORIGIN}/media/img/ab/abc-og.jpg</g:image_link>`,
        "<g:price>120000 VND</g:price>",
        "<g:availability>in_stock</g:availability>",
        "<g:brand>Quế Văn Yên</g:brand>",
        "<g:condition>new</g:condition>",
        "<g:identifier_exists>no</g:identifier_exists>",
      ].map((line) => `      ${line}`),
    );
  });

  it("escape & < > \" ' và bỏ ký tự điều khiển, XML vẫn parse được", () => {
    const xml = buildMerchantFeed(
      [
        product({
          sku: `A&B<1>"'`,
          name: "Quế & Trà\u0001",
          spec: "",
          short_description: 'Độ ẩm < 12% & "thơm"\u000B',
        }),
      ],
      absoluteUrl,
    );
    expect(values(xml, "g:id")).toEqual(["A&amp;B&lt;1&gt;&quot;&apos;"]);
    expect(values(xml, "g:title")).toEqual(["Quế &amp; Trà"]);
    expect(values(xml, "g:description")).toEqual(["Độ ẩm &lt; 12% &amp; &quot;thơm&quot;"]);
    const doc = new new Window().DOMParser().parseFromString(xml, "application/xml");
    expect(doc.getElementsByTagName("item")).toHaveLength(1);
    expect(doc.getElementsByTagName("g:title")[0]?.textContent).toBe("Quế & Trà");
  });

  it("mô tả là văn bản thuần: bỏ thẻ HTML, gộp xuống dòng", () => {
    const xml = buildMerchantFeed(
      [product({ short_description: "<p>Quế <b>ống</b></p>\n\nthơm" })],
      absoluteUrl,
    );
    expect(values(xml, "g:description")).toEqual(["Quế ống thơm"]);
  });

  it("thiếu mô tả ngắn thì lấy seo_description, thiếu cả hai thì lấy tiêu đề", () => {
    const xml = buildMerchantFeed(
      [
        product({ short_description: null, seo_description: "Mô tả SEO" }),
        product({ short_description: "  ", seo_description: null }),
      ],
      absoluteUrl,
    );
    expect(values(xml, "g:description")).toEqual(["Mô tả SEO", "Quế ống Gói 500 g"]);
  });

  it("tiêu đề tối đa 150 ký tự, mô tả tối đa 5000", () => {
    const long = "quế ".repeat(2000);
    const xml = buildMerchantFeed([product({ name: long, short_description: long })], absoluteUrl);
    expect(values(xml, "g:title")[0]?.length).toBeLessThanOrEqual(150);
    expect(values(xml, "g:description")[0]?.length).toBeLessThanOrEqual(5000);
  });

  it("tên đã kết thúc bằng quy cách thì tiêu đề không lặp", () => {
    const xml = buildMerchantFeed(
      [
        product({ name: "Tinh dầu quế 10 ML", spec: "10 ml" }),
        product({ name: "Tinh dầu quế 110 ml", spec: "10 ml" }),
      ],
      absoluteUrl,
    );
    expect(values(xml, "g:title")).toEqual(["Tinh dầu quế 10 ML", "Tinh dầu quế 110 ml 10 ml"]);
  });

  it("giữ nguyên availability của DTO", () => {
    const xml = buildMerchantFeed([product({ availability: "out_of_stock" })], absoluteUrl);
    expect(values(xml, "g:availability")).toEqual(["out_of_stock"]);
  });

  it("không có og_image thì lấy ảnh đầu", () => {
    const second = { ...IMAGE, url: "/media/img/cd/hai.webp" };
    const xml = buildMerchantFeed(
      [product({ og_image: null, images: [IMAGE, second] })],
      absoluteUrl,
    );
    expect(values(xml, "g:image_link")).toEqual([`${ORIGIN}${IMAGE.url}`]);
  });

  it("thiếu giá hoặc ảnh thì bỏ sản phẩm đó và ghi log", () => {
    const xml = buildMerchantFeed(
      [
        product({ sku: "KHONG-GIA", retail_price: null }),
        product({ sku: "KHONG-ANH", og_image: null, images: [] }),
        product({ sku: "DU" }),
      ],
      absoluteUrl,
    );
    expect(values(xml, "g:id")).toEqual(["DU"]);
    expect(warn.mock.calls.map((c: unknown[]) => c[0])).toEqual([
      'feed_item_skipped: sku="KHONG-GIA" thiếu giá',
      'feed_item_skipped: sku="KHONG-ANH" thiếu ảnh',
    ]);
  });
});

describe("GET /feed/google-merchant.xml", () => {
  /** API giả: cắt `all` theo limit, offset như backend. */
  function stubApi(all: PublicProductOut[], failAtOffset?: number) {
    const offsets: number[] = [];
    vi.stubGlobal("fetch", async (request: Request) => {
      const url = new URL(request.url);
      expect(url.pathname).toBe("/api/public/products");
      const offset = Number(url.searchParams.get("offset"));
      const limit = Number(url.searchParams.get("limit"));
      offsets.push(offset);
      if (offset === failAtOffset) {
        return new Response("chậm lại", { status: 429, headers: { "retry-after": "17" } });
      }
      return Response.json(all.slice(offset, offset + limit));
    });
    return offsets;
  }

  const get = () =>
    GET({
      request: new Request("http://localhost/feed/google-merchant.xml"),
    } as Parameters<typeof GET>[0]);

  it("120 sản phẩm: đọc hai trang, đủ và không lặp, cache như sitemap", async () => {
    const offsets = stubApi(many(120));
    const response = await get();
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/xml; charset=utf-8");
    expect(response.headers.get("cache-control")).toBe("public, max-age=3600");
    const ids = values(await response.text(), "g:id");
    expect(ids).toHaveLength(120);
    expect(new Set(ids).size).toBe(120);
    expect(offsets).toEqual([0, 100]);
  });

  it("đúng 100 sản phẩm: đọc thêm một trang rỗng rồi dừng", async () => {
    const offsets = stubApi(many(100));
    expect(values(await (await get()).text(), "g:id")).toHaveLength(100);
    expect(offsets).toEqual([0, 100]);
  });

  it("sản phẩm lặp giữa hai trang chỉ vào feed một lần", async () => {
    const all = many(101);
    all[100] = all[99] as PublicProductOut;
    stubApi(all);
    expect(values(await (await get()).text(), "g:id")).toHaveLength(100);
  });

  it("API không bao giờ trả trang thiếu: dừng ở trần 50 trang và ghi log", async () => {
    const full = many(100);
    const fetchMock = vi.fn(async () => Response.json(full));
    vi.stubGlobal("fetch", fetchMock);
    expect((await get()).status).toBe(200);
    expect(MAX_PRODUCT_PAGES).toBe(50);
    expect(fetchMock).toHaveBeenCalledTimes(50);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("product_list_truncated"));
  });

  it("trang thứ hai lỗi: 503, không cache, không trả feed thiếu", async () => {
    stubApi(many(120), 100);
    const response = await get();
    expect(response.status).toBe(503);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("retry-after")).toBe("17");
    expect(await response.text()).not.toContain("<rss");
  });
});
