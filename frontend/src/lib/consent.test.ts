// Đồng ý cookie, nạp GTM muộn, click_buy và view_item (frontend-seo.md 7.1–7.3).

import { getViteConfig } from "astro/config";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { Window as HappyWindow } from "happy-dom";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createViteServer } from "vitest/node";
import { CONSENT_KEY, gtmId, LOAD_DELAY_MS, parseChoice, startConsent } from "./consent";
import { pushViewItem } from "./view-item";

const GTM = "GTM-ABC123";
const saved = (granted: boolean) =>
  JSON.stringify({ v: 1, ads: granted, analytics: granted, at: "2026-11-29T00:00:00.000Z" });

const BODY = `
  <a href="https://shopee.vn/x" data-channel="shopee" data-sku="SKU-1"><span id="mua">Mua</span></a>
  <a href="https://zalo.me/x" data-channel="zalo" id="mua-zalo">Zalo</a>
  <select data-channel="khac" id="khong-phai-nut-mua"></select>
  <a href="/chinh-sach-bao-mat#rut-lai-dong-y" data-consent-open id="mo">Cài đặt cookie</a>
  <section id="consent-banner" hidden>
    <button type="button" data-consent-choice="all" id="dong-y">Đồng ý</button>
    <button type="button" data-consent-choice="necessary" id="can-thiet">Chỉ cần thiết</button>
  </section>`;

type Options = { id?: string; stored?: string | null; before?: unknown[] };

/** Một trang mới: meta GTM, lựa chọn đã lưu, và timer ghi lại để test tự bấm giờ. */
function page({ id = GTM, stored = null, before = [] }: Options = {}) {
  const happy = new HappyWindow({
    // Không tải gtm.js thật.
    settings: { disableJavaScriptFileLoading: true, handleDisabledFileLoadingAsSuccess: true },
  });
  const win = happy as unknown as Window & typeof globalThis & { dataLayer?: unknown[] };
  const doc = win.document;
  if (id) doc.head.innerHTML = `<meta name="vyc-gtm-id" content="${id}">`;
  doc.body.innerHTML = BODY;
  if (stored !== null) win.localStorage.setItem(CONSENT_KEY, stored);
  if (before.length > 0) win.dataLayer = [...before];

  const timers: { run: () => void; ms: number }[] = [];
  Object.assign(win, {
    setTimeout: (run: () => void, ms: number) => timers.push({ run, ms }),
    requestIdleCallback: (run: () => void) => run(),
  });
  Object.defineProperty(doc, "readyState", { value: "loading", configurable: true });

  startConsent(win);

  const el = (name: string) => doc.getElementById(name) as HTMLElement;
  return {
    win,
    doc,
    timers,
    el,
    banner: el("consent-banner"),
    click: (name: string) => el(name).click(),
    interact: (type = "pointerdown") => win.dispatchEvent(new win.Event(type)),
    load: () => win.dispatchEvent(new win.Event("load")),
    gtmScripts: () => [...doc.querySelectorAll('script[src*="googletagmanager.com"]')],
    /** Lệnh gtag đổi về mảng cho dễ so, sự kiện giữ nguyên. */
    layer: () =>
      (win.dataLayer ?? []).map((x) =>
        Object.prototype.toString.call(x) === "[object Arguments]"
          ? Array.from(x as ArrayLike<unknown>)
          : x,
      ),
    events: (name: string) =>
      (win.dataLayer ?? []).filter((x) => (x as { event?: string }).event === name),
  };
}

const all = (value: "granted" | "denied") => ({
  ad_storage: value,
  ad_user_data: value,
  ad_personalization: value,
  analytics_storage: value,
});

describe("gtmId và parseChoice", () => {
  it.each(["", "  ", undefined, "UA-1", "GTM-", 'GTM-A"><script>', "GTM-A&x=1"])(
    "GTM_ID %j coi như tắt",
    (raw) => {
      expect(gtmId(raw)).toBeNull();
    },
  );

  it("nhận ID đúng dạng, bỏ khoảng trắng thừa", () => {
    expect(gtmId(" GTM-ABC123 ")).toBe(GTM);
  });

  it.each([null, "", "{", "null", "1", '{"v":2,"ads":true,"analytics":true}', '{"v":1}'])(
    "lựa chọn lưu %j coi như chưa chọn",
    (raw) => {
      expect(parseChoice(raw)).toBeNull();
    },
  );
});

describe("chưa chọn", () => {
  it("hiện banner, mặc định từ chối hết, tương tác cũng không nạp gì", () => {
    const p = page();
    expect(p.banner.hidden).toBe(false);
    expect(p.layer()).toEqual([["consent", "default", all("denied")]]);
    p.interact();
    p.load();
    expect(p.timers).toEqual([]);
    expect(p.gtmScripts()).toEqual([]);
  });

  it("lệnh consent đứng trước sự kiện trang đã đẩy sẵn", () => {
    const p = page({ before: [{ event: "view_item" }] });
    expect(p.layer()).toEqual([["consent", "default", all("denied")], { event: "view_item" }]);
  });

  it("«Đồng ý»: lưu, update granted, ẩn banner, nạp GTM đúng một lần", () => {
    const p = page();
    p.click("dong-y");
    expect(p.banner.hidden).toBe(true);
    expect(parseChoice(p.win.localStorage.getItem(CONSENT_KEY))).toMatchObject({
      ads: true,
      analytics: true,
    });
    expect(p.layer()[1]).toEqual(["consent", "update", all("granted")]);
    expect(p.layer()[2]).toMatchObject({ event: "gtm.js" });
    p.click("dong-y");
    expect(p.gtmScripts().map((s) => s.getAttribute("src"))).toEqual([
      `https://www.googletagmanager.com/gtm.js?id=${GTM}`,
    ]);
  });

  it("«Chỉ cần thiết»: lưu, update denied, không nạp gì", () => {
    const p = page();
    p.click("can-thiet");
    p.interact();
    expect(p.banner.hidden).toBe(true);
    expect(parseChoice(p.win.localStorage.getItem(CONSENT_KEY))).toMatchObject({
      ads: false,
      analytics: false,
    });
    expect(p.layer()[1]).toEqual(["consent", "update", all("denied")]);
    expect(p.gtmScripts()).toEqual([]);
  });

  it.each(["", "abc"])("GTM_ID %j: không hỏi, không lưu, không nạp gì", (id) => {
    const p = page({ id });
    expect(p.banner.hidden).toBe(true);
    expect(p.layer()).toEqual([["consent", "default", all("denied")]]);
    p.interact();
    p.load();
    expect(p.banner.hidden).toBe(true);
    expect(p.win.localStorage.getItem(CONSENT_KEY)).toBeNull();
    expect(p.timers).toEqual([]);
    expect(p.gtmScripts()).toEqual([]);
  });

  it.each(["", "abc"])("GTM_ID %j: «Cài đặt cookie» không mở banner, link giữ nguyên", (id) => {
    const p = page({ id });
    let prevented: boolean | undefined;
    // Nghe ở window nên chạy sau listener của consent; chặn luôn để happy-dom khỏi chuyển trang.
    p.win.addEventListener("click", (event) => {
      prevented = event.defaultPrevented;
      event.preventDefault();
    });
    p.click("mo");
    expect(prevented).toBe(false);
    expect(p.banner.hidden).toBe(true);
    expect(p.win.localStorage.getItem(CONSENT_KEY)).toBeNull();
  });

  it("localStorage bị chặn: banner vẫn chạy", () => {
    const win = new HappyWindow() as unknown as Window;
    win.document.head.innerHTML = `<meta name="vyc-gtm-id" content="${GTM}">`;
    win.document.body.innerHTML = BODY;
    Object.defineProperty(win, "localStorage", {
      get() {
        throw new Error("SecurityError");
      },
    });
    startConsent(win);
    const banner = win.document.getElementById("consent-banner") as HTMLElement;
    expect(banner.hidden).toBe(false);
    win.document.getElementById("can-thiet")?.click();
    expect(banner.hidden).toBe(true);
  });
});

describe("đã chọn từ trước", () => {
  it.each(["pointerdown", "keydown", "scroll", "touchstart"])(
    "đã đồng ý: ẩn banner, nạp ở %s đầu tiên",
    (type) => {
      const p = page({ stored: saved(true) });
      expect(p.banner.hidden).toBe(true);
      expect(p.layer()).toEqual([
        ["consent", "default", all("denied")],
        ["consent", "update", all("granted")],
      ]);
      expect(p.gtmScripts()).toEqual([]);
      p.interact(type);
      p.interact(type);
      expect(p.gtmScripts()).toHaveLength(1);
    },
  );

  it("đã đồng ý, không tương tác: nạp sau load cộng 4 giây", () => {
    const p = page({ stored: saved(true) });
    expect(p.timers).toEqual([]);
    p.load();
    expect(p.timers.map((t) => t.ms)).toEqual([LOAD_DELAY_MS]);
    expect(p.gtmScripts()).toEqual([]);
    p.timers[0]?.run();
    expect(p.gtmScripts()).toHaveLength(1);
  });

  it.each([
    ["«Chỉ cần thiết»", GTM, saved(false)],
    ["đã đồng ý nhưng GTM_ID trống", "", saved(true)],
    ["đã đồng ý nhưng GTM_ID sai dạng", "abc", saved(true)],
  ])("%s: không nạp gì", (_name, id, stored) => {
    const p = page({ id, stored });
    p.interact();
    p.load();
    expect(p.banner.hidden).toBe(true);
    expect(p.timers).toEqual([]);
    expect(p.gtmScripts()).toEqual([]);
  });
});

describe("rút lại đồng ý", () => {
  it("«Cài đặt cookie» mở lại banner, không chuyển trang, focus vào nút đầu", () => {
    const p = page({ stored: saved(false) });
    const event = new p.win.MouseEvent("click", { bubbles: true, cancelable: true });
    p.el("mo").dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(p.banner.hidden).toBe(false);
    expect(p.doc.activeElement?.id).toBe("dong-y");
  });

  it("rút sau khi GTM đã nạp: gửi update denied, trang sau không nạp", () => {
    const p = page({ stored: saved(true) });
    p.interact();
    p.click("mo");
    p.click("can-thiet");
    expect(p.layer().at(-1)).toEqual(["consent", "update", all("denied")]);
    const next = page({ stored: p.win.localStorage.getItem(CONSENT_KEY) });
    next.interact();
    expect(next.gtmScripts()).toEqual([]);
  });

  it("rút trước khi GTM kịp nạp: không nạp nữa", () => {
    const p = page({ stored: saved(true) });
    p.click("can-thiet");
    p.interact();
    p.load();
    p.timers[0]?.run();
    expect(p.gtmScripts()).toEqual([]);
  });
});

describe("click_buy", () => {
  it("bấm vào chữ trong nút mua: đẩy channel và sku, gửi bằng beacon", () => {
    const p = page();
    p.click("mua");
    expect(p.events("click_buy")).toEqual([
      { event: "click_buy", channel: "shopee", sku: "SKU-1", transport_type: "beacon" },
    ]);
  });

  it("nút ở trang chủ không có data-sku: sku null", () => {
    const p = page();
    p.click("mua-zalo");
    expect(p.events("click_buy")).toEqual([
      { event: "click_buy", channel: "zalo", sku: null, transport_type: "beacon" },
    ]);
  });

  it("bấm nút giữa cũng tính, nút phải thì không", () => {
    const p = page();
    for (const button of [1, 2]) {
      p.el("mua").dispatchEvent(new p.win.MouseEvent("auxclick", { bubbles: true, button }));
    }
    expect(p.events("click_buy")).toHaveLength(1);
  });

  it("phần tử khác có data-channel không phải nút mua", () => {
    const p = page();
    p.click("khong-phai-nut-mua");
    expect(p.events("click_buy")).toEqual([]);
  });
});

describe("view_item", () => {
  it("đẩy sku và giá dạng số", () => {
    const target: { dataLayer?: unknown[] } = {};
    pushViewItem(target, { sku: "SKU-1", price: "120000" });
    expect(target.dataLayer).toEqual([
      { event: "view_item", items: [{ item_id: "SKU-1", price: 120000 }] },
    ]);
  });

  it("sản phẩm «Liên hệ» không gửi giá", () => {
    const target: { dataLayer?: unknown[] } = {};
    pushViewItem(target, { sku: "SKU-1" });
    expect(target.dataLayer).toEqual([{ event: "view_item", items: [{ item_id: "SKU-1" }] }]);
  });
});

describe("SiteLayout", () => {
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
    vi.unstubAllEnvs();
  });

  async function render(id: string) {
    vi.stubEnv("GTM_ID", id);
    server.moduleGraph.invalidateAll();
    const layout = await server.ssrLoadModule("/src/layouts/SiteLayout.astro");
    return container.renderToString(layout.default, {
      props: { title: "t", description: "d", path: "/" },
    });
  }

  it.each([
    [GTM, true],
    ["", false],
  ])(
    "GTM_ID %j: HTML có banner ẩn sẵn, link «Cài đặt cookie», meta chỉ khi bật",
    async (id, on) => {
      const html = await render(id);
      expect(html).toMatch(/<section[^>]*id="consent-banner"[^>]*\shidden/);
      expect(html).toContain('data-consent-choice="all"');
      expect(html).toContain('data-consent-choice="necessary"');
      expect(html).toContain('href="/chinh-sach-bao-mat#rut-lai-dong-y"');
      expect(html).toContain("data-consent-open");
      // Astro nuốt dấu xuống dòng giữa câu và link.
      expect(html).toMatch(/đồng ý\.\s+<a href="\/chinh-sach-bao-mat"/);
      expect(html.includes(`<meta name="vyc-gtm-id" content="${GTM}"`)).toBe(on);
      // Chưa đồng ý thì HTML không được kéo gì từ Google.
      expect(html).not.toContain("googletagmanager.com");
    },
  );
});
