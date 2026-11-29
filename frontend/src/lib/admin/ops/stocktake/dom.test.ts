// Hành vi màn kiểm kê trên đúng markup của trang: dựng _StocktakeScreen.astro bằng Astro Container
// API rồi nạp vào happy-dom. API và tiếng bíp là giả.

import { getViteConfig } from "astro/config";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { Window } from "happy-dom";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createViteServer } from "vitest/node";
import { ApiRequestError } from "../../../../scripts/admin/api";
import { bindStocktake, PENDING_INPUT, SEND_FAILED, type StocktakeDeps } from "./dom";
import type { StocktakeResponse } from "./model";

let server: Awaited<ReturnType<typeof createViteServer>>;
let html: string;

beforeAll(async () => {
  const config = await getViteConfig({})({ command: "serve", mode: "test" });
  server = await createViteServer({
    ...config,
    // Tắt websocket: test render khác chạy song song đã giữ cổng HMR mặc định.
    server: { middlewareMode: true, ws: false },
    appType: "custom",
  });
  const mod = await server.ssrLoadModule("/src/pages/quan-ly/kiem-ke/_StocktakeScreen.astro");
  const container = await AstroContainer.create();
  html = await container.renderToString(mod.default);
}, 60000);

afterAll(async () => {
  await server.close();
});

const MATCHED: StocktakeResponse = { matched: ["NL-1"], missing: [], unexpected: [] };

function mount(post: StocktakeDeps["post"] = async () => MATCHED) {
  const window = new Window();
  window.document.body.innerHTML = html;
  const document = window.document as unknown as Document;
  const $ = <T extends HTMLElement = HTMLElement>(name: string): T => {
    const found = document.querySelector<T>(`[data-${name}]`);
    if (!found) throw new Error(`Không thấy data-${name}`);
    return found;
  };
  const deps = { post: vi.fn(post), beepOk: vi.fn(), beepError: vi.fn() };
  bindStocktake($("stocktake"), deps);
  const input = $<HTMLInputElement>("scan");
  const scan = (code: string) => {
    input.value = code;
    input.dispatchEvent(
      new window.KeyboardEvent("keydown", { key: "Enter" }) as unknown as KeyboardEvent,
    );
  };
  const codes = () => [...$("codes").children].map((item) => item.textContent);
  const check = $<HTMLButtonElement>("check");
  const reset = $<HTMLButtonElement>("reset");
  return { deps, $, document, input, scan, codes, check, reset };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("màn kiểm kê", () => {
  it("ban đầu: ô quét mở và giữ focus, chưa kiểm hay làm lại được", () => {
    const { input, document, check, reset, $ } = mount();
    expect(input.disabled).toBe(false);
    expect(document.activeElement).toBe(input);
    expect(check.disabled).toBe(true);
    expect(reset.disabled).toBe(true);
    expect($("count").textContent).toBe("0");
  });

  it("quét hoặc gõ rồi Enter: mã vào danh sách (mới nhất trước), ô được xoá, bíp đúng", () => {
    const { scan, codes, input, deps, $ } = mount();
    scan("nl-2611-0001");
    scan("NL-2611-0002");
    expect(codes()).toEqual(["NL-2611-0002", "NL-2611-0001"]);
    expect($("count").textContent).toBe("2");
    expect($("scan-ok").textContent).toBe("Đã quét NL-2611-0002");
    expect(input.value).toBe("");
    expect(deps.beepOk).toHaveBeenCalledTimes(2);
    expect(deps.post).not.toHaveBeenCalled();
  });

  it("mã trùng bị bỏ, báo chữ và bíp sai", () => {
    const { scan, codes, deps, $ } = mount();
    scan("NL-1");
    scan("nl-1");
    expect(codes()).toEqual(["NL-1"]);
    expect($("scan-error").hidden).toBe(false);
    expect($("scan-error").textContent).toContain("đã quét rồi");
    expect($("scan-ok").textContent).toBe("");
    expect(deps.beepError).toHaveBeenCalledOnce();
    scan("NL-2");
    expect($("scan-error").hidden).toBe(true);
  });

  it("AC-07: gửi danh sách, hiện nhóm Thiếu và Thừa đúng response, danh sách vẫn còn", async () => {
    const { scan, codes, check, deps, $, document, input } = mount(async () => ({
      matched: ["NL-1"],
      missing: [{ code: "NL-9", material: "Quế vụn", grade: "Loại 1", weight_kg: "18.20" }],
      unexpected: [{ code: "NL-X", reason: "NOT_FOUND" }],
    }));
    scan("NL-1");
    scan("NL-X");
    check.click();
    await settle();
    expect(deps.post).toHaveBeenCalledWith(["NL-1", "NL-X"]);
    const missing = document.querySelector('[data-group="missing"]');
    expect(missing?.textContent).toContain("Thiếu 1 lô");
    expect(missing?.textContent).toContain("NL-9 (Quế vụn Loại 1, 18,2 kg)");
    expect(document.querySelector('[data-group="unexpected"]')?.textContent).toContain(
      "NL-X: Không có trong hệ thống",
    );
    expect(document.querySelector("[data-matched]")).toBeNull();
    expect(codes()).toEqual(["NL-X", "NL-1"]);
    expect($("stale").hidden).toBe(true);
    expect(document.activeElement).toBe(input);
  });

  it("cả hai nhóm rỗng thì báo Khớp", async () => {
    const { scan, check, document } = mount();
    scan("NL-1");
    check.click();
    await settle();
    expect(document.querySelector("[data-matched]")?.textContent).toBe("Khớp: đủ 1 lô trong kho");
    expect(document.querySelector("[data-group]")).toBeNull();
  });

  it("quét thêm sau khi kiểm: kết quả cũ được ghi là chưa tính mã mới; mã trùng thì không", async () => {
    const { scan, check, $ } = mount();
    scan("NL-1");
    check.click();
    await settle();
    scan("NL-1");
    expect($("stale").hidden).toBe(true);
    scan("NL-2");
    expect($("stale").hidden).toBe(false);
    check.click();
    await settle();
    expect($("stale").hidden).toBe(true);
  });

  it("đang gửi: không gửi lần hai, không làm lại được; quét thêm vẫn nhận nhưng không vào lần đó", async () => {
    let answer: (value: StocktakeResponse) => void = () => {};
    const { scan, check, reset, deps, $ } = mount(
      () =>
        new Promise<StocktakeResponse>((resolve) => {
          answer = resolve;
        }),
    );
    scan("NL-1");
    check.click();
    expect(check.disabled).toBe(true);
    expect(reset.disabled).toBe(true);
    scan("NL-2");
    expect(check.disabled).toBe(true);
    check.click();
    answer(MATCHED);
    await settle();
    expect(deps.post).toHaveBeenCalledTimes(1);
    expect(deps.post).toHaveBeenCalledWith(["NL-1"]);
    expect($("stale").hidden).toBe(false);
    expect(check.disabled).toBe(false);
    expect(reset.disabled).toBe(false);
  });

  it("ô quét còn chữ chưa Enter thì chưa gửi", () => {
    const { scan, check, input, deps, $ } = mount();
    scan("NL-1");
    input.value = "NL-26";
    check.click();
    expect(deps.post).not.toHaveBeenCalled();
    expect($("send-error").textContent).toBe(PENDING_INPUT);
    expect(input.value).toBe("NL-26");
  });

  it.each([
    [new ApiRequestError(503, "HTTP_503", "Hệ thống đang bận"), "Hệ thống đang bận"],
    [new TypeError("Failed to fetch"), SEND_FAILED],
  ])("gửi lỗi (%s): báo lỗi, giữ danh sách, gửi lại được", async (failure, message) => {
    const { scan, codes, check, $ } = mount(async () => {
      throw failure;
    });
    scan("NL-1");
    check.click();
    await settle();
    expect($("send-error").textContent).toBe(message);
    expect($("send-error").hidden).toBe(false);
    expect(codes()).toEqual(["NL-1"]);
    expect($("result").children).toHaveLength(0);
    expect(check.disabled).toBe(false);
  });

  it("Làm lại: hỏi trước; «Giữ lại» và ✕ không xoá gì", async () => {
    const { scan, codes, reset, $ } = mount();
    scan("NL-1");
    scan("NL-2");
    const dialog = $<HTMLDialogElement>("reset-dialog");
    for (const button of ["reset-keep", "reset-close"]) {
      reset.click();
      expect(dialog.open).toBe(true);
      expect($("reset-title").textContent).toBe("Xóa 2 bao đã quét?");
      $(button).click();
      expect(dialog.open).toBe(false);
      expect(codes()).toHaveLength(2);
    }
  });

  it("Làm lại rồi «Xóa»: sạch danh sách và kết quả, mã cũ quét lại được", async () => {
    const { scan, codes, check, reset, $ } = mount();
    scan("NL-1");
    check.click();
    await settle();
    reset.click();
    $("reset-confirm").click();
    expect($<HTMLDialogElement>("reset-dialog").open).toBe(false);
    expect(codes()).toEqual([]);
    expect($("count").textContent).toBe("0");
    expect($("result").children).toHaveLength(0);
    expect($("scan-ok").textContent).toBe("");
    expect($("stale").hidden).toBe(true);
    expect(check.disabled).toBe(true);
    expect(reset.disabled).toBe(true);
    scan("NL-1");
    expect(codes()).toEqual(["NL-1"]);
  });
});
