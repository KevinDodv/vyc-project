// Dựng /q/<mã> và /truy-xuat ở hai trạng thái bật và tắt mẫu (Astro Container API).

import { getViteConfig } from "astro/config";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createViteServer } from "vitest/node";
import { BUSINESS } from "../business";
import { MESSAGES } from "./view";

let server: Awaited<ReturnType<typeof createViteServer>>;
let container: AstroContainer;

beforeAll(async () => {
  const config = await getViteConfig({})({ command: "serve", mode: "test" });
  server = await createViteServer({
    ...config,
    // DEV tắt như bản build, để TRACE_DEMO quyết định bật hay tắt mẫu.
    define: { ...config.define, "import.meta.env.DEV": "false" },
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
  vi.unstubAllEnvs();
});

async function render(url: string) {
  const serial = /^\/q\/([^?]*)/.exec(url)?.[1];
  const file = serial === undefined ? "/src/pages/truy-xuat.astro" : "/src/pages/q/[serial].astro";
  const mod = await server.ssrLoadModule(file);
  const response = await container.renderToResponse(mod.default, {
    params: serial === undefined ? {} : { serial },
    request: new Request(`http://localhost${url}`),
    routeType: "page",
    partial: false,
  });
  return { response, html: await response.text() };
}

const ROBOTS_META = 'name="robots" content="noindex, nofollow"';
/** Câu của nhãn trên màn, khác chữ «mẫu» nằm trong dữ liệu mẫu. */
const BANNER = "MẪU: trang đang chạy bằng dữ liệu mẫu";

describe("mẫu tắt", () => {
  it.each([
    "/q/DEMO-OK",
    "/q/ABCDEFGHJK",
    "/q/sai.dinh.dang",
    "/truy-xuat",
    "/truy-xuat?ma=DEMO-OK",
  ])("%s: «chưa mở» kèm liên hệ, không kết luận thật hay giả", async (url) => {
    vi.stubEnv("TRACE_DEMO", "");
    const { response, html } = await render(url);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    expect(html).toContain(ROBOTS_META);
    expect(html).toContain(MESSAGES.CLOSED);
    expect(html).toContain(BUSINESS.phone);
    expect(html).not.toContain(MESSAGES.NOT_FOUND);
    expect(html).not.toContain("có thể không chính hãng");
    expect(html).not.toContain("Sản phẩm chính hãng");
    expect(html).not.toContain(BANNER);
    // Không có phần tử này thì script không đẩy trace_scan.
    expect(html).not.toContain('id="trace-event"');
    expect(html).not.toContain("<form");
  });
});

describe("mẫu bật", () => {
  it.each([
    ["/q/DEMO-OK", 200],
    ["/q/DEMO-UNASSIGNED", 200],
    ["/q/DEMO-VOID", 200],
    ["/q/DEMO-RECALLED", 200],
    ["/q/DEMO-MANYSCAN", 200],
    ["/q/DEMO-NOAREA", 200],
    ["/q/ABCDEFGHJK", 404],
    ["/q/sai.dinh.dang", 404],
    ["/truy-xuat", 200],
    ["/truy-xuat?ma=", 200],
  ])("%s có nhãn MẪU", async (url, status) => {
    vi.stubEnv("TRACE_DEMO", "1");
    const { response, html } = await render(url);
    expect(response.status).toBe(status);
    expect(html).toContain(BANNER);
    expect(html).not.toContain(MESSAGES.CLOSED);
  });

  it("mã ngoài danh sách mẫu: «không có trong hệ thống», noindex", async () => {
    vi.stubEnv("TRACE_DEMO", "1");
    const { response, html } = await render("/q/ABCDEFGHJK");
    expect(html).toContain(MESSAGES.NOT_FOUND);
    expect(html).toContain('data-result="NOT_FOUND"');
    expect(html).toContain(ROBOTS_META);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });

  it("/truy-xuat có form và được index", async () => {
    vi.stubEnv("TRACE_DEMO", "1");
    const { response, html } = await render("/truy-xuat");
    expect(html).toContain("<form");
    expect(html).not.toContain('name="robots"');
    expect(response.headers.get("x-robots-tag")).toBeNull();
  });

  it("/truy-xuat?ma= chuyển 303 sang /q/<mã chuẩn>, giữ UTM", async () => {
    vi.stubEnv("TRACE_DEMO", "1");
    const { response } = await render("/truy-xuat?ma=%20demo-ok%20&utm_source=tem");
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toMatch(/\/q\/DEMO-OK\?utm_source=tem$/);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });
});
