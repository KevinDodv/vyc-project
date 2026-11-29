// Consent Mode v2 (basic mode), nạp GTM muộn và sự kiện click_buy (frontend-seo.md 7.1–7.3).
// Chạy trên trình duyệt qua <script> của TagLoader.astro (file ngoài, vì CSP chặn script inline).

export const CONSENT_KEY = "vyc-consent";
/** Chưa tương tác thì nạp GTM sau `load` ngần này mili giây. */
export const LOAD_DELAY_MS = 4000;

export type ConsentChoice = { v: 1; ads: boolean; analytics: boolean; at: string /* ISO */ };

type Win = Window & { dataLayer?: unknown[] };

/** GTM_ID đúng dạng mới dùng; rỗng hoặc sai dạng coi như tắt. */
export function gtmId(raw: string | null | undefined): string | null {
  const id = (raw ?? "").trim();
  return /^GTM-[A-Z0-9]+$/.test(id) ? id : null;
}

export function parseChoice(raw: string | null): ConsentChoice | null {
  try {
    const c = JSON.parse(raw ?? "null");
    return c?.v === 1 && typeof c.ads === "boolean" && typeof c.analytics === "boolean" ? c : null;
  } catch {
    return null;
  }
}

export function toConsent({ ads, analytics }: Pick<ConsentChoice, "ads" | "analytics">) {
  const ad = ads ? "granted" : "denied";
  return {
    ad_storage: ad,
    ad_user_data: ad,
    ad_personalization: ad,
    analytics_storage: analytics ? "granted" : "denied",
  };
}

/** GTM chỉ hiểu lệnh gtag khi phần tử đẩy vào là đối tượng `arguments`, không phải mảng. */
function command(..._args: unknown[]): IArguments {
  // biome-ignore lint/complexity/noArguments: GTM đòi đúng đối tượng arguments.
  return arguments;
}

// Chrome chặn localStorage (chế độ chặn dữ liệu trang) thì truy cập là ném lỗi.
function readStored(win: Win): ConsentChoice | null {
  try {
    return parseChoice(win.localStorage.getItem(CONSENT_KEY));
  } catch {
    return null;
  }
}

function store(win: Win, choice: ConsentChoice): void {
  try {
    win.localStorage.setItem(CONSENT_KEY, JSON.stringify(choice));
  } catch {
    // Không lưu được: lựa chọn chỉ có hiệu lực ở trang này, trang sau hỏi lại.
  }
}

/** Gọi một lần mỗi trang. Banner (ConsentBanner.astro) và meta `vyc-gtm-id` có thể vắng. */
export function startConsent(win: Win): void {
  const doc = win.document;
  const id = gtmId(doc.querySelector('meta[name="vyc-gtm-id"]')?.getAttribute("content"));
  const saved = readStored(win);
  let allowed = Boolean(saved && (saved.ads || saved.analytics));
  let loaded = false;

  win.dataLayer ||= [];
  const dataLayer = win.dataLayer;
  const initial = [command("consent", "default", toConsent({ ads: false, analytics: false }))];
  if (saved && allowed) initial.push(command("consent", "update", toConsent(saved)));
  // Đặt lên đầu hàng: script của trang (view_item, trace_scan) có thể đã đẩy sự kiện trước.
  dataLayer.unshift(...initial);

  function load(): void {
    if (!id || !allowed || loaded) return;
    loaded = true;
    dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" });
    const script = doc.createElement("script");
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtm.js?id=${id}`;
    doc.head.appendChild(script);
  }

  /** Đã đồng ý từ trước: nạp ở tương tác đầu tiên, hoặc sau `load` một lúc khi trình duyệt rảnh. */
  function loadLater(): void {
    for (const type of ["pointerdown", "keydown", "scroll", "touchstart"]) {
      win.addEventListener(type, load, { once: true, passive: true });
    }
    const afterLoad = () =>
      win.setTimeout(() => {
        if (win.requestIdleCallback) win.requestIdleCallback(() => load());
        else load();
      }, LOAD_DELAY_MS);
    if (doc.readyState === "complete") afterLoad();
    else win.addEventListener("load", afterLoad, { once: true });
  }

  if (id && allowed) loadLater();

  // Không có mã GTM thì không dùng cookie của Google nên không hỏi: coi như trang không có banner.
  const banner = id ? doc.getElementById("consent-banner") : null;
  if (banner && !saved) banner.hidden = false;

  function choose(granted: boolean): void {
    const choice: ConsentChoice = {
      v: 1,
      ads: granted,
      analytics: granted,
      at: new Date().toISOString(),
    };
    store(win, choice);
    allowed = granted;
    dataLayer.push(command("consent", "update", toConsent(choice)));
    if (banner) banner.hidden = true;
    // Bấm nút đã là một tương tác nên nạp ngay; «Chỉ cần thiết» thì load() tự bỏ qua.
    load();
  }

  function onBuy(target: Element): void {
    const link = target.closest<HTMLAnchorElement>("a[data-channel]");
    if (!link) return;
    dataLayer.push({
      event: "click_buy",
      channel: link.dataset.channel,
      // null để GTM không giữ sku của sự kiện trước.
      sku: link.dataset.sku || null,
      transport_type: "beacon",
    });
  }

  doc.addEventListener("click", (event) => {
    const target = event.target as Element;
    const button = target.closest<HTMLElement>("[data-consent-choice]");
    if (button) {
      choose(button.dataset.consentChoice === "all");
      return;
    }
    // «Cài đặt cookie»: không có banner thì để link chạy như thường.
    if (banner && target.closest("[data-consent-open]")) {
      event.preventDefault();
      banner.hidden = false;
      banner.querySelector<HTMLElement>("[data-consent-choice]")?.focus();
      return;
    }
    onBuy(target);
  });
  // Bấm nút giữa để mở tab mới không phát sự kiện click.
  doc.addEventListener("auxclick", (event) => {
    if (event.button === 1) onBuy(event.target as Element);
  });
}
