/** Phía trình duyệt của màn kiểm kê (task #136). Chỉ dựng DOM bằng createElement và textContent.
 *  Danh sách mã nằm trong bộ nhớ trang, giữ cả sau khi kiểm (quét thêm bao vừa tìm thấy rồi kiểm lại),
 *  chỉ xoá khi bấm «Làm lại». Ô quét giữ focus để máy quét USB (gõ mã + Enter) dùng được ngay. */

import { ApiRequestError, api } from "../../../../scripts/admin/api";
import { beepError, beepOk } from "../shared/beep";
import { addScan, resultView, type StocktakeResponse, type Tone } from "./model";

export type StocktakeDeps = {
  post: (codes: string[]) => Promise<StocktakeResponse>;
  beepOk: () => unknown;
  beepError: () => unknown;
};

export const PENDING_INPUT =
  "Ô quét còn chữ chưa thêm: bấm Enter để thêm, hoặc xoá đi rồi bấm Kiểm tra";
export const SEND_FAILED = "Chưa gửi được, danh sách đã quét vẫn còn. Bấm Kiểm tra lại.";

const defaults: StocktakeDeps = {
  post: (codes) => api.post<StocktakeResponse>("/stocktakes", { scanned_codes: codes }),
  beepOk,
  beepError,
};

const BANNER: Record<Tone, string> = {
  missing: "alert-error",
  unexpected: "alert-warning",
};
const NUMBER: Record<Tone, string> = { missing: "text-error", unexpected: "text-warning" };

export function bindStocktake(root: HTMLElement, deps: StocktakeDeps = defaults): void {
  const find = <T extends HTMLElement = HTMLElement>(name: string): T => {
    const node = root.querySelector<T>(`[data-${name}]`);
    if (!node) throw new Error(`Thiếu phần tử data-${name}`);
    return node;
  };
  const scanInput = find<HTMLInputElement>("scan");
  const scanOk = find("scan-ok");
  const scanError = find("scan-error");
  const count = find("count");
  const resetButton = find<HTMLButtonElement>("reset");
  const codeList = find("codes");
  const stale = find("stale");
  const resultBox = find("result");
  const sendError = find("send-error");
  const checkButton = find<HTMLButtonElement>("check");
  const dialog = find<HTMLDialogElement>("reset-dialog");
  const dialogTitle = find("reset-title");
  const keepButton = find<HTMLButtonElement>("reset-keep");
  const closeButton = find<HTMLButtonElement>("reset-close");
  const confirmButton = find<HTMLButtonElement>("reset-confirm");

  let codes: string[] = [];
  /** Danh sách đã gửi cho kết quả đang hiện; null khi chưa có kết quả. */
  let checked: string[] | null = null;
  let sending = false;

  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className = "", text = "") => {
    const node = root.ownerDocument.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  };
  const focusScan = () => scanInput.focus({ preventScroll: true });

  function showAlert(box: HTMLElement, message: string): void {
    box.textContent = message;
    box.hidden = message === "";
  }

  function showScan(ok: string, error = ""): void {
    scanOk.textContent = ok;
    showAlert(scanError, error);
  }

  function render(): void {
    count.textContent = String(codes.length);
    codeList.replaceChildren(
      ...codes.toReversed().map((code) => el("li", "badge badge-lg badge-outline font-mono", code)),
    );
    resetButton.disabled = sending || codes.length === 0;
    checkButton.disabled = sending || codes.length === 0;
    checkButton.textContent = sending ? "Đang kiểm…" : "Kiểm tra";
    // Danh sách chỉ dài thêm cho tới khi làm lại, nên so độ dài là đủ.
    stale.hidden = checked === null || checked.length === codes.length;
  }

  function renderResult(response: StocktakeResponse): void {
    const view = resultView(response);
    const banners = view.groups.map((group) => {
      const box = el("section", `alert alert-soft ${BANNER[group.tone]} block`);
      box.dataset.group = group.tone;
      const list = el("ul", "mt-1 flex flex-col gap-1 break-words");
      list.append(...group.items.map((item) => el("li", "", item)));
      box.append(el("h2", "text-lg font-bold", `${group.title}:`), list);
      return box;
    });
    if (view.matchedMessage) {
      const box = el("p", "alert alert-success alert-soft text-lg font-bold", view.matchedMessage);
      box.dataset.matched = "";
      banners.push(box);
    }
    const stats = el("dl", "grid grid-cols-2 gap-3 sm:grid-cols-4");
    stats.append(
      ...view.stats.map((stat) => {
        const card = el("div", "flex flex-col rounded-box border border-base-300 bg-base-100 p-3");
        card.append(
          el("dt", "order-2 text-sm opacity-70", stat.label),
          el(
            "dd",
            `text-3xl font-bold ${stat.tone ? NUMBER[stat.tone] : ""}`.trim(),
            String(stat.value),
          ),
        );
        return card;
      }),
    );
    resultBox.replaceChildren(...banners, stats);
  }

  function scan(): void {
    const outcome = addScan(codes, scanInput.value);
    scanInput.value = "";
    if (outcome.kind === "empty") return;
    if (outcome.kind === "rejected") {
      deps.beepError();
      showScan("", outcome.message);
      return;
    }
    codes = outcome.codes;
    deps.beepOk();
    showScan(`Đã quét ${outcome.code}`);
    showAlert(sendError, "");
    render();
  }

  async function check(): Promise<void> {
    if (sending || codes.length === 0) return;
    if (scanInput.value.trim() !== "") {
      showAlert(sendError, PENDING_INPUT);
      focusScan();
      return;
    }
    // Quét tiếp trong lúc chờ vẫn được: `codes` được thay bằng mảng mới, bản gửi đi giữ nguyên.
    const sent = codes;
    sending = true;
    showScan("");
    showAlert(sendError, "");
    render();
    try {
      const response = await deps.post([...sent]);
      checked = sent;
      renderResult(response);
      sending = false;
      render();
      resultBox.scrollIntoView({ block: "nearest" });
    } catch (error) {
      sending = false;
      render();
      deps.beepError();
      showAlert(sendError, error instanceof ApiRequestError ? error.message : SEND_FAILED);
    }
    focusScan();
  }

  function reset(): void {
    codes = [];
    checked = null;
    scanInput.value = "";
    resultBox.replaceChildren();
    showScan("");
    showAlert(sendError, "");
    render();
    dialog.close();
  }

  scanInput.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" || event.isComposing) return;
    event.preventDefault();
    scan();
  });
  checkButton.addEventListener("click", () => void check());
  resetButton.addEventListener("click", () => {
    dialogTitle.textContent = `Xóa ${codes.length} bao đã quét?`;
    dialog.showModal();
  });
  keepButton.addEventListener("click", () => dialog.close());
  closeButton.addEventListener("click", () => dialog.close());
  confirmButton.addEventListener("click", reset);
  // Đóng bằng cách nào (kể cả Esc) cũng trả focus về ô quét, để Enter của máy quét không bấm «Làm lại».
  dialog.addEventListener("close", focusScan);

  scanInput.disabled = false;
  render();
  focusScan();
}
