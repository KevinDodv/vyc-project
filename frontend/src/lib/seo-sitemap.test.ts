import { Window } from "happy-dom";
import { describe, expect, it } from "vitest";
import { buildRobotsTxt, buildSitemapXml, escapeXml, sitemapEntries, w3cDate } from "./seo-sitemap";
import { absoluteUrl } from "./url";

const ORIGIN = "https://quevanyen.example"; // khớp tests/stubs/astro-env-server.ts

const locs = (xml: string) => [...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1] ?? "");

describe("escapeXml", () => {
  it("thay năm ký tự đặc biệt bằng thực thể", () => {
    expect(escapeXml(`a&b<c>d"e'f`)).toBe("a&amp;b&lt;c&gt;d&quot;e&apos;f");
  });
  it("bỏ ký tự không hợp lệ trong XML 1.0, giữ tiếng Việt và emoji", () => {
    expect(escapeXml("Quế\u0001\u000B￿\uD800 🌿")).toBe("Quế 🌿");
  });
});

describe("w3cDate", () => {
  it("đổi về UTC đến giây", () => {
    expect(w3cDate("2026-11-29T08:30:15.123456+07:00")).toBe("2026-11-29T01:30:15Z");
    expect(w3cDate("2026-11-29T01:30:15Z")).toBe("2026-11-29T01:30:15Z");
  });
  it("thiếu hoặc sai thì null", () => {
    expect(w3cDate(null)).toBeNull();
    expect(w3cDate(undefined)).toBeNull();
    expect(w3cDate("hôm qua")).toBeNull();
  });
});

describe("sitemap", () => {
  const updated_at = "2026-11-01T00:00:00Z";

  it("có trang chủ, danh sách, sản phẩm, trang tĩnh với URL tuyệt đối và lastmod", () => {
    const xml = buildSitemapXml(
      sitemapEntries([{ slug: "que-ong", updated_at }], [{ slug: "lien-he" }]),
      absoluteUrl,
    );
    expect(locs(xml)).toEqual([
      `${ORIGIN}/`,
      `${ORIGIN}/san-pham`,
      `${ORIGIN}/san-pham/que-ong`,
      `${ORIGIN}/lien-he`,
    ]);
    expect(xml).toContain(`/san-pham/que-ong</loc><lastmod>${updated_at}</lastmod>`);
    expect(xml).toContain("/lien-he</loc></url>");
  });

  it("slug có ký tự đặc biệt vẫn ra XML hợp lệ", () => {
    const slug = `que&tra<1>"'\u0001/?#`;
    const xml = buildSitemapXml(sitemapEntries([{ slug }], []), absoluteUrl);
    expect(locs(xml)[2]).toBe(`${ORIGIN}/san-pham/que%26tra%3C1%3E%22&apos;%01%2F%3F%23`);
    const doc = new new Window().DOMParser().parseFromString(xml, "application/xml");
    expect(doc.getElementsByTagName("loc")).toHaveLength(3);
  });

  it("escape cả URL do toUrl trả về", () => {
    const xml = buildSitemapXml([{ path: "/a" }], () => "https://x.example/?a=1&b=<2>");
    expect(xml).toContain("<loc>https://x.example/?a=1&amp;b=&lt;2&gt;</loc>");
  });

  it("không bao giờ có /q/ hay /quan-ly, kể cả khi slug cố tình trùng", () => {
    const items = ["q", "Q", "quan-ly", "q/ABC", "..", ".", "", "../quan-ly"].map((slug) => ({
      slug,
    }));
    const urls = locs(buildSitemapXml(sitemapEntries(items, items), absoluteUrl));
    for (const url of urls) {
      expect(new URL(url).pathname.toLowerCase()).not.toMatch(/^\/(q|quan-ly)(\/|$)/);
    }
  });

  it("slug rỗng, . và .. bị bỏ", () => {
    const items = [{ slug: "" }, { slug: "." }, { slug: ".." }];
    expect(sitemapEntries(items, items)).toEqual([{ path: "/" }, { path: "/san-pham" }]);
  });
});

describe("robots.txt", () => {
  it("chặn /q/, /quan-ly, /api/ và khai báo sitemap tuyệt đối", () => {
    expect(buildRobotsTxt(absoluteUrl)).toBe(
      [
        "User-agent: *",
        "Disallow: /q/",
        "Disallow: /quan-ly",
        "Disallow: /api/",
        `Sitemap: ${ORIGIN}/sitemap.xml`,
        "",
      ].join("\n"),
    );
  });
});
