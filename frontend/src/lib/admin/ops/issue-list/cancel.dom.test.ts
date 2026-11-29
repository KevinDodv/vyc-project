// @vitest-environment happy-dom
// Hộp xác nhận hủy phiếu xuất, API giả.
import { describe, expect, it, vi } from "vitest";
import { ApiRequestError } from "../../../../scripts/admin/api";
import { bindCancel, type CancelDeps, REASON_REQUIRED } from "./cancel";

function mount(needsReason: boolean, post: CancelDeps["post"] = async () => ({})) {
  document.body.innerHTML = `
    <button id="open" data-cancel="5" ${needsReason ? "data-cancel-needs-reason" : ""}></button>
    <dialog data-cancel-dialog>
      <label data-cancel-reason-field hidden><textarea data-cancel-reason></textarea></label>
      <p data-cancel-error hidden></p>
      <button data-cancel-keep></button>
      <button data-cancel-confirm></button>
    </dialog>`;
  const deps = { post: vi.fn(post), reload: vi.fn() };
  bindCancel(document, deps);
  const $ = <T extends HTMLElement = HTMLElement>(selector: string): T => {
    const found = document.querySelector<T>(selector);
    if (!found) throw new Error(`Không thấy ${selector}`);
    return found;
  };
  return {
    deps,
    $,
    dialog: $<HTMLDialogElement>("[data-cancel-dialog]"),
    confirm: $<HTMLButtonElement>("[data-cancel-confirm]"),
    reason: $<HTMLTextAreaElement>("[data-cancel-reason]"),
  };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("hủy phiếu xuất", () => {
  it("bấm Hủy chỉ mở hộp xác nhận; «Không hủy» đóng lại, không gọi API", () => {
    const { deps, $, dialog } = mount(false);
    $("#open").click();
    expect(dialog.open).toBe(true);
    $("[data-cancel-keep]").click();
    expect(dialog.open).toBe(false);
    expect(deps.post).not.toHaveBeenCalled();
  });

  it("BR-06: phiếu trong ngày không hỏi lý do, hủy xong tải lại", async () => {
    const { deps, $, confirm } = mount(false);
    $("#open").click();
    expect($("[data-cancel-reason-field]").hidden).toBe(true);
    confirm.click();
    await settle();
    expect(deps.post).toHaveBeenCalledWith("/issues/5/cancel", {});
    expect(deps.reload).toHaveBeenCalledOnce();
  });

  it("BR-06: phiếu ngày trước thiếu lý do thì không gửi", async () => {
    const { deps, $, confirm, reason } = mount(true);
    $("#open").click();
    expect($("[data-cancel-reason-field]").hidden).toBe(false);
    reason.value = "   ";
    confirm.click();
    await settle();
    expect(deps.post).not.toHaveBeenCalled();
    expect($("[data-cancel-error]").textContent).toBe(REASON_REQUIRED);
    reason.value = " Cân nhầm ";
    confirm.click();
    await settle();
    expect(deps.post).toHaveBeenCalledWith("/issues/5/cancel", { reason: "Cân nhầm" });
  });

  it("BR-21: RESTOCK_BLOCKED hiện nguyên câu của máy chủ, bấm lại được", async () => {
    const message = "Người bán «Thương lái Bình» đang ngừng dùng, hãy dùng lại rồi hủy phiếu";
    const { deps, $, dialog, confirm } = mount(false, async () => {
      throw new ApiRequestError(409, "RESTOCK_BLOCKED", message);
    });
    $("#open").click();
    confirm.click();
    await settle();
    expect($("[data-cancel-error]").textContent).toBe(message);
    expect($("[data-cancel-error]").hidden).toBe(false);
    expect(confirm.disabled).toBe(false);
    expect(dialog.open).toBe(true);
    expect(deps.reload).not.toHaveBeenCalled();
  });

  it("đang gửi thì bấm thêm không gửi lần hai", async () => {
    let release = () => {};
    const { deps, $, confirm } = mount(
      false,
      () => new Promise<void>((resolve) => (release = resolve)),
    );
    $("#open").click();
    confirm.click();
    confirm.click();
    expect(deps.post).toHaveBeenCalledOnce();
    expect(confirm.disabled).toBe(true);
    release();
    await settle();
    expect(deps.reload).toHaveBeenCalledOnce();
  });
});
