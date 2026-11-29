/** Hộp xác nhận hủy phiếu (BR-05). Nút «Hủy» của mỗi dòng mang `data-cancel` (id phiếu);
 *  phiếu đã qua ngày lập thì bắt ghi lý do. Hủy xong tải lại danh sách. */

import { api } from "../../../../scripts/admin/api";
import { parseApiError } from "../../form";

export type CancelDeps = {
  post: (path: string, body: unknown) => Promise<unknown>;
  reload: () => void;
};

export const REASON_REQUIRED = "Phiếu đã qua ngày lập, hãy ghi lý do hủy";

const defaults: CancelDeps = {
  post: (path, body) => api.post(path, body),
  reload: () => window.location.reload(),
};

export function bindCancel(root: ParentNode, deps: CancelDeps = defaults): void {
  const dialog = root.querySelector<HTMLDialogElement>("[data-cancel-dialog]");
  if (!dialog) return;
  const part = <T extends HTMLElement>(name: string): T => {
    const found = dialog.querySelector<T>(`[data-cancel-${name}]`);
    if (!found) throw new Error(`Hộp hủy phiếu thiếu data-cancel-${name}`);
    return found;
  };
  const title = part("title");
  const summary = part("summary");
  const reasonField = part("reason-field");
  const reason = part<HTMLTextAreaElement>("reason");
  const error = part("error");
  const confirm = part<HTMLButtonElement>("confirm");
  const keep = part<HTMLButtonElement>("keep");

  let target: { id: string; needsReason: boolean } | null = null;
  let sending = false;

  const showError = (message: string | null) => {
    error.textContent = message ?? "";
    error.hidden = !message;
  };
  const setSending = (value: boolean) => {
    sending = value;
    confirm.disabled = value;
    keep.disabled = value;
  };

  for (const button of root.querySelectorAll<HTMLElement>("[data-cancel]")) {
    button.addEventListener("click", () => {
      const { cancel, cancelCode, cancelLabel, cancelNeedsReason } = button.dataset;
      if (!cancel) return;
      target = { id: cancel, needsReason: cancelNeedsReason !== undefined };
      title.textContent = `Hủy phiếu ${cancelCode ?? ""}?`;
      summary.textContent = cancelLabel ?? "";
      reasonField.hidden = !target.needsReason;
      reason.value = "";
      showError(null);
      setSending(false);
      dialog.showModal();
    });
  }

  keep.addEventListener("click", () => dialog.close());
  // Đang gửi thì phím Esc không đóng hộp, để người dùng thấy kết quả.
  dialog.addEventListener("cancel", (event) => {
    if (sending) event.preventDefault();
  });

  confirm.addEventListener("click", async () => {
    if (!target || sending) return;
    const text = reason.value.trim();
    if (target.needsReason && !text) {
      showError(REASON_REQUIRED);
      reason.focus();
      return;
    }
    showError(null);
    setSending(true);
    try {
      await deps.post(`/receipts/${target.id}/cancel`, target.needsReason ? { reason: text } : {});
      deps.reload();
    } catch (failure) {
      const parsed = parseApiError(failure);
      showError([parsed.general, ...Object.values(parsed.fields)].filter(Boolean).join(". "));
      setSending(false);
    }
  });
}
