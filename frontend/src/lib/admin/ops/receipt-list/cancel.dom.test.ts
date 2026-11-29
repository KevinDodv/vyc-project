// @vitest-environment happy-dom
// Hộp xác nhận hủy phiếu, API giả.
import { describe, expect, it, vi } from "vitest";
import { ApiRequestError } from "../../../../scripts/admin/api";
import { bindCancel, type CancelDeps, REASON_REQUIRED } from "./cancel";

const PARTS = `
  <dialog data-cancel-dialog>
    <h2 data-cancel-title></h2>
    <p data-cancel-summary></p>
    <label data-cancel-reason-field hidden><textarea data-cancel-reason></textarea></label>
    <p data-cancel-error hidden></p>
    <button data-cancel-keep></button>
    <button data-cancel-confirm></button>
  </dialog>`;

function mount(post: CancelDeps["post"] = async () => ({})) {
  document.body.innerHTML = `
    <button id="today" data-cancel="5" data-cancel-code="PN-1" data-cancel-label="Hùng · 8 kg"></button>
    <button id="old" data-cancel="4" data-cancel-code="PN-0" data-cancel-needs-reason></button>
    ${PARTS}`;
  const deps = { post: vi.fn(post), reload: vi.fn() };
  bindCancel(document, deps);
  const $ = <T extends HTMLElement = HTMLElement>(selector: string): T => {
    const found = document.querySelector<T>(selector);
    if (!found) throw new Error(`Không thấy ${selector}`);
    return found;
  };
  const dialog = $<HTMLDialogElement>("[data-cancel-dialog]");
  const confirm = $<HTMLButtonElement>("[data-cancel-confirm]");
  const reason = $<HTMLTextAreaElement>("[data-cancel-reason]");
  return { deps, $, dialog, confirm, reason };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("hủy phiếu", () => {
  it("bấm Hủy chỉ mở hộp xác nhận; «Không hủy» đóng lại, không gọi API", () => {
    const { deps, $, dialog } = mount();
    $("#today").click();
    expect(dialog.open).toBe(true);
    expect($("[data-cancel-title]").textContent).toBe("Hủy phiếu PN-1?");
    expect($("[data-cancel-summary]").textContent).toBe("Hùng · 8 kg");
    $("[data-cancel-keep]").click();
    expect(dialog.open).toBe(false);
    expect(deps.post).not.toHaveBeenCalled();
  });

  it("phiếu trong ngày: không hỏi lý do, hủy xong tải lại", async () => {
    const { deps, $, confirm } = mount();
    $("#today").click();
    expect($("[data-cancel-reason-field]").hidden).toBe(true);
    confirm.click();
    await settle();
    expect(deps.post).toHaveBeenCalledWith("/receipts/5/cancel", {});
    expect(deps.reload).toHaveBeenCalledOnce();
  });

  it("BR-05: phiếu ngày trước thiếu lý do thì không gửi", async () => {
    const { deps, $, confirm, reason } = mount();
    $("#old").click();
    expect($("[data-cancel-reason-field]").hidden).toBe(false);
    reason.value = "   ";
    confirm.click();
    await settle();
    expect(deps.post).not.toHaveBeenCalled();
    expect($("[data-cancel-error]").textContent).toBe(REASON_REQUIRED);
    reason.value = " Cân nhầm ";
    confirm.click();
    await settle();
    expect(deps.post).toHaveBeenCalledWith("/receipts/4/cancel", { reason: "Cân nhầm" });
  });

  it("máy chủ từ chối: hiện nguyên câu lỗi, không tải lại, bấm lại được", async () => {
    const message = "Chỉ chủ doanh nghiệp được sửa phiếu ngày trước";
    const { deps, $, dialog, confirm } = mount(async () => {
      throw new ApiRequestError(403, "FORBIDDEN", message);
    });
    $("#today").click();
    confirm.click();
    await settle();
    expect($("[data-cancel-error]").textContent).toBe(message);
    expect($("[data-cancel-error]").hidden).toBe(false);
    expect(confirm.disabled).toBe(false);
    expect(dialog.open).toBe(true);
    expect(deps.reload).not.toHaveBeenCalled();
  });

  it("đang gửi thì bấm thêm không gửi lần hai; mở phiếu khác xoá lỗi, lý do cũ", async () => {
    let release = () => {};
    const { deps, $, confirm, reason } = mount(
      () => new Promise<void>((resolve) => (release = resolve)),
    );
    $("#old").click();
    reason.value = "x";
    confirm.click();
    confirm.click();
    expect(deps.post).toHaveBeenCalledOnce();
    expect(confirm.disabled).toBe(true);
    release();
    await settle();
    $("#today").click();
    expect(reason.value).toBe("");
    expect(confirm.disabled).toBe(false);
  });
});
