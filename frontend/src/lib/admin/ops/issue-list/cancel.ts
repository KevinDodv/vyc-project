/** Hộp xác nhận hủy phiếu xuất (BR-06). Nút «Hủy phiếu» mang `data-cancel` (id phiếu); phiếu đã qua
 *  ngày lập thì bắt ghi lý do. Hủy xong tải lại trang. Lỗi của máy chủ hiện nguyên câu, ví dụ
 *  RESTOCK_BLOCKED (BR-21) nêu tên thứ đang ngừng dùng và cách gỡ. */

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
  const opener = root.querySelector<HTMLElement>("[data-cancel]");
  if (!dialog || !opener) return;
  const part = <T extends HTMLElement>(name: string): T => {
    const found = dialog.querySelector<T>(`[data-cancel-${name}]`);
    if (!found) throw new Error(`Hộp hủy phiếu thiếu data-cancel-${name}`);
    return found;
  };
  const reasonField = part("reason-field");
  const reason = part<HTMLTextAreaElement>("reason");
  const error = part("error");
  const confirm = part<HTMLButtonElement>("confirm");
  const keep = part<HTMLButtonElement>("keep");
  const needsReason = opener.dataset.cancelNeedsReason !== undefined;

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

  opener.addEventListener("click", () => {
    reasonField.hidden = !needsReason;
    reason.value = "";
    showError(null);
    setSending(false);
    dialog.showModal();
  });

  keep.addEventListener("click", () => dialog.close());
  // Đang gửi thì phím Esc không đóng hộp, để người dùng thấy kết quả.
  dialog.addEventListener("cancel", (event) => {
    if (sending) event.preventDefault();
  });

  confirm.addEventListener("click", async () => {
    if (sending) return;
    const text = reason.value.trim();
    if (needsReason && !text) {
      showError(REASON_REQUIRED);
      reason.focus();
      return;
    }
    showError(null);
    setSending(true);
    try {
      const path = `/issues/${opener.dataset.cancel}/cancel`;
      await deps.post(path, needsReason ? { reason: text } : {});
      deps.reload();
    } catch (failure) {
      const parsed = parseApiError(failure);
      showError([parsed.general, ...Object.values(parsed.fields)].filter(Boolean).join(". "));
      setSending(false);
    }
  });
}
