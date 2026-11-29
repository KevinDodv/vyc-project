/** Phía trình duyệt của màn lập phiếu xuất quế khô (task #118). Chỉ dựng DOM bằng createElement và
 *  textContent. Luật nằm ở `model.ts`. Ô quét giữ focus để máy quét USB (gõ mã + Enter) dùng được ngay. */

import { ApiRequestError, api } from "../../../../scripts/admin/api";
import { beepError, beepOk } from "../shared/beep";
import { formatKg, formatVnd } from "../shared/format";
import { normalizeScanCode } from "../shared/scan";
import { parseWeight } from "../shared/weight";
import {
  availableLots,
  type Buyer,
  buildIssueBody,
  buildLine,
  type Channel,
  type Draft,
  defaultChannel,
  duplicateProblem,
  gradeTag,
  isLotCode,
  type Lot,
  lineAmount,
  lotProblem,
  lotSubtitle,
  type MaterialChoice,
  matchesBuyer,
  parsePrice,
  printPath,
  ratioText,
  type SaleLine,
  totals,
  unknownLotMessage,
} from "./model";

type PageData = { buyers: Buyer[]; materials: MaterialChoice[]; owner: boolean };

const EDITABLE = "input, select, textarea";

const TILE = "btn h-auto min-h-16 flex-col gap-1 px-5 py-3 text-lg";

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = "",
  text = "",
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function tile(label: string, sub: string, selected: boolean): HTMLButtonElement {
  const button = el("button", `${TILE} ${selected ? "btn-primary" : "btn-outline"}`);
  button.type = "button";
  button.setAttribute("aria-pressed", String(selected));
  button.append(el("span", "", label));
  if (sub) button.append(el("span", "text-sm font-normal", sub));
  return button;
}

function errorText(error: unknown, fallback: string): string {
  return error instanceof ApiRequestError ? error.message : fallback;
}

export function bindIssueForm(root: HTMLElement): void {
  const find = <T extends HTMLElement = HTMLElement>(name: string): T => {
    const node = root.querySelector<T>(`[data-${name}]`);
    if (!node) throw new Error(`Thiếu phần tử data-${name}`);
    return node;
  };
  const data = JSON.parse(find("page-data").textContent ?? "") as PageData;

  const buyerPicker = find("buyer-picker");
  const buyerSearch = find<HTMLInputElement>("buyer-search");
  const buyerList = find("buyer-list");
  const buyerChosen = find("buyer-chosen");
  const buyerName = find("buyer-name");
  const channelSelect = find<HTMLSelectElement>("channel");
  const materialBox = find("materials");
  const gradeBox = find("grades");
  const scanInput = find<HTMLInputElement>("scan");
  const scanOk = find("scan-ok");
  const scanError = find("scan-error");
  const stockBox = find("stock");
  const stockNote = find("stock-note");
  const pickedBox = find("picked");
  const weightInput = find<HTMLInputElement>("weight");
  const weightRead = find("weight-read");
  const priceInput = find<HTMLInputElement>("price");
  const draftRatio = find("draft-ratio");
  const lineError = find("line-error");
  const linesBody = find("lines");
  const totalKg = find("total-kg");
  const totalAmount = find("total-amount");
  const saveError = find("save-error");
  const saveButton = find<HTMLButtonElement>("save");

  let buyer: Buyer | null = null;
  let material: MaterialChoice | null = null;
  let gradeId: number | null = null;
  let draftLots: Lot[] = [];
  let stock: Lot[] = [];
  const lines: SaleLine[] = [];
  let saving = false;
  let pendingScans = 0;
  let scanQueue: Promise<void> = Promise.resolve();
  /** Tăng mỗi lần tải danh sách lô: câu trả lời về muộn của lần trước bị bỏ. */
  let stockRequest = 0;

  const grade = () => material?.grades.find((g) => g.id === gradeId) ?? null;
  const draft = (): Draft => ({
    material,
    grade: grade(),
    lots: draftLots,
    weight: weightInput.value,
    price: priceInput.value,
  });

  const focusScan = () => scanInput.focus({ preventScroll: true });

  function showScan(message: string, ok: boolean): void {
    scanOk.textContent = ok ? message : "";
    scanError.textContent = ok ? "" : message;
    scanError.hidden = ok || message === "";
  }

  function showAlert(box: HTMLElement, message: string): void {
    box.textContent = message;
    box.hidden = message === "";
  }

  // --------------------------------------------------------------------------- người mua

  function renderBuyers(): void {
    const found = data.buyers.filter((b) => matchesBuyer(b, buyerSearch.value));
    buyerList.replaceChildren(
      ...found.map((b) => {
        const button = tile(b.name, b.phone, false);
        button.addEventListener("click", () => chooseBuyer(b));
        return button;
      }),
    );
    if (found.length === 0) buyerList.append(el("p", "opacity-70", "Không có người mua phù hợp."));
  }

  function chooseBuyer(next: Buyer | null): void {
    buyer = next;
    buyerPicker.hidden = next !== null;
    buyerChosen.hidden = next === null;
    buyerName.textContent = next?.name ?? "";
    if (next) channelSelect.value = defaultChannel(next.kind) satisfies Channel;
    showAlert(saveError, "");
    if (!next) buyerSearch.focus();
  }

  // --------------------------------------------------------------------------- nguyên liệu, hạng, lô

  function renderChoices(): void {
    materialBox.replaceChildren(
      ...data.materials.map((m) => {
        const button = tile(m.name, "", m.id === material?.id);
        button.addEventListener("click", () => chooseMaterial(m));
        return button;
      }),
    );
    gradeBox.replaceChildren(
      ...(material?.grades ?? []).map((g) => {
        const price = g.price === null ? "chưa có giá" : `bán ${formatVnd(g.price)}/kg`;
        const button = tile(g.name, price, g.id === gradeId);
        button.addEventListener("click", () => chooseGrade(g.id));
        return button;
      }),
    );
    if (!material) gradeBox.append(el("p", "opacity-70", "Chọn nguyên liệu trước."));
  }

  function chooseMaterial(next: MaterialChoice): void {
    if (next.id === material?.id) return;
    material = next;
    gradeId = null;
    draftLots = [];
    stock = [];
    priceInput.value = "";
    showScan("", true);
    showAlert(lineError, "");
    renderChoices();
    renderDraft();
    void loadStock();
  }

  function chooseGrade(id: number): void {
    gradeId = id;
    const price = grade()?.price ?? null;
    priceInput.value = price === null ? "" : String(price);
    showAlert(lineError, "");
    renderChoices();
    renderDraft();
  }

  async function loadStock(): Promise<void> {
    const current = ++stockRequest;
    const chosen = material;
    if (!chosen) return;
    stockNote.textContent = "Đang tải danh sách lô…";
    try {
      const lots = await api.get<Lot[]>(`/material-lots?status=IN_STOCK&material_id=${chosen.id}`);
      if (current !== stockRequest) return;
      stock = lots;
      stockNote.textContent = lots.length ? "" : `Không còn lô ${chosen.name} nào trong kho.`;
    } catch (error) {
      if (current !== stockRequest) return;
      stock = [];
      stockNote.textContent = errorText(error, "Chưa tải được danh sách lô, bấm lại nguyên liệu.");
      material = null;
      renderChoices();
    }
    renderDraft();
  }

  function lotButton(lot: Lot): HTMLButtonElement {
    const selected = draftLots.some((l) => l.code === lot.code);
    const button = tile(lot.code, lotSubtitle(lot), selected);
    button.dataset.lot = lot.code;
    const tags = el("span", "flex gap-1");
    const mismatch = material && gradeId !== null ? gradeTag(lot, material, gradeId) : null;
    if (mismatch) tags.append(el("span", "badge badge-ghost text-base-content", mismatch));
    if (lot.stream === "GENERAL") {
      tags.append(el("span", "badge badge-neutral font-bold", "CHUNG"));
    }
    if (tags.childElementCount) button.append(tags);
    button.addEventListener("click", () => {
      if (draftLots.some((l) => l.code === lot.code)) removeDraftLot(lot.code);
      else {
        draftLots = [...draftLots, lot];
        showScan(`Đã chọn lô ${lot.code}`, true);
        renderDraft();
      }
    });
    return button;
  }

  function removeDraftLot(code: string): void {
    draftLots = draftLots.filter((l) => l.code !== code);
    showScan(`Đã bỏ lô ${code}`, true);
    renderDraft();
  }

  function renderDraft(): void {
    stockBox.replaceChildren(...availableLots(stock, lines).map(lotButton));
    pickedBox.replaceChildren(
      ...draftLots.map((lot) => {
        const item = el("li", "flex flex-wrap items-center gap-2");
        item.dataset.picked = lot.code;
        item.append(el("span", "font-mono font-bold", lot.code), el("span", "", lotSubtitle(lot)));
        const mismatch = material && gradeId !== null ? gradeTag(lot, material, gradeId) : null;
        if (mismatch) item.append(el("span", "badge badge-ghost", mismatch));
        if (lot.stream === "GENERAL") {
          item.append(el("span", "badge badge-neutral font-bold", "CHUNG"));
        }
        const remove = el("button", "btn btn-sm btn-outline", "Bỏ");
        remove.type = "button";
        remove.setAttribute("aria-label", `Bỏ lô ${lot.code}`);
        remove.addEventListener("click", () => removeDraftLot(lot.code));
        item.append(remove);
        return item;
      }),
    );
    renderWeight();
  }

  /** Hiện lại số cân đã đọc (gõ «1.180» là 1,18 kg) và dòng phụ cân mua → cân bán cho chủ. */
  function renderWeight(): void {
    const weight = parseWeight(weightInput.value);
    if (weightInput.value.trim() === "") weightRead.textContent = "";
    else {
      weightRead.textContent =
        weight === null ? "Chưa đọc được số cân" : `= ${formatKg(weight)} kg`;
    }
    const ratio = data.owner && weight !== null ? ratioText(weight, draftLots) : null;
    showAlert(draftRatio, ratio ?? "");
  }

  // --------------------------------------------------------------------------- quét

  function scanFailed(message: string): void {
    beepError();
    showScan(message, false);
    // Thanh tổng dính ở chân màn hình: đưa chữ đỏ vào giữa để không bị che.
    scanError.scrollIntoView({ block: "center" });
  }

  async function handleScan(code: string): Promise<void> {
    const chosen = material;
    if (!chosen || gradeId === null) return scanFailed("Chọn nguyên liệu và loại bán trước");
    const duplicate = duplicateProblem(code, lines, draftLots);
    if (duplicate) return scanFailed(duplicate);
    if (!isLotCode(code)) return scanFailed(unknownLotMessage(code));
    let lot: Lot;
    try {
      lot = await api.get<Lot>(`/material-lots/by-code/${code}`);
    } catch (error) {
      if (error instanceof ApiRequestError && error.status === 404) {
        return scanFailed(unknownLotMessage(code));
      }
      return scanFailed(errorText(error, `Chưa kiểm được lô ${code}, quét lại`));
    }
    // Trong lúc chờ, người dùng có thể đã đổi nguyên liệu hoặc bấm chọn đúng lô này.
    if (material?.id !== chosen.id) return scanFailed(`Đã đổi nguyên liệu, quét lại lô ${code}`);
    const problem = lotProblem(lot, chosen) ?? duplicateProblem(lot.code, lines, draftLots);
    if (problem) {
      if (lot.status !== "IN_STOCK") stock = stock.filter((l) => l.code !== lot.code);
      renderDraft();
      return scanFailed(problem);
    }
    draftLots = [...draftLots, lot];
    // Lô mới nhập sau lúc tải danh sách: thêm vào cuối.
    if (!stock.some((l) => l.code === lot.code)) stock = [...stock, lot];
    beepOk();
    showScan(`Đã quét lô ${lot.code}`, true);
    renderDraft();
  }

  /** Các lần quét xử lý lần lượt, để quét nhanh hai lần cùng mã vẫn báo trùng. */
  function queueScan(raw: string): void {
    const code = normalizeScanCode(raw);
    if (!code) return;
    showAlert(saveError, "");
    pendingScans += 1;
    scanQueue = scanQueue
      .then(() => handleScan(code))
      .catch(() => scanFailed(`Chưa kiểm được lô ${code}, quét lại`))
      .finally(() => {
        pendingScans -= 1;
      });
  }

  /** Máy quét bắn vào ô số (đang gõ dở): tách mã lô ra, trả lại phần số đã gõ. */
  function takeStrayScan(input: HTMLInputElement): boolean {
    const at = input.value.toUpperCase().indexOf("NL-");
    if (at < 0) return false;
    const code = input.value.slice(at);
    input.value = input.value.slice(0, at);
    renderWeight();
    focusScan();
    queueScan(code);
    return true;
  }

  // --------------------------------------------------------------------------- dòng và lưu

  function addLine(): void {
    if (pendingScans > 0) {
      showAlert(lineError, "Đang kiểm lô vừa quét, bấm lại sau giây lát");
      return;
    }
    const result = buildLine(draft());
    if (!result.ok) {
      showAlert(lineError, result.message);
      if (result.field === "weight") weightInput.focus();
      else if (result.field === "price") priceInput.focus();
      else focusScan();
      return;
    }
    lines.push(result.line);
    draftLots = [];
    weightInput.value = "";
    const price = grade()?.price ?? null;
    priceInput.value = price === null ? "" : String(price);
    showAlert(lineError, "");
    showAlert(saveError, "");
    showScan(`Đã thêm dòng ${lines.length}`, true);
    renderLines();
    renderDraft();
    focusScan();
  }

  function renderLines(): void {
    linesBody.replaceChildren(
      ...lines.map((line, index) => {
        const row = el("tr");
        const name = el("td", "", `${line.material_name} ${line.grade_name}`);
        const ratio = data.owner ? ratioText(line.weight_kg, line.lots) : null;
        if (ratio) {
          const sub = el("div", "text-sm opacity-70", ratio);
          sub.dataset.ratio = "";
          name.append(sub);
        }
        const remove = el("button", "btn btn-sm btn-outline", "Bỏ");
        remove.type = "button";
        remove.setAttribute("aria-label", `Bỏ dòng ${index + 1}`);
        remove.addEventListener("click", () => {
          lines.splice(index, 1);
          renderLines();
          renderDraft();
        });
        const action = el("td");
        action.append(remove);
        row.append(
          el("td", "", String(index + 1)),
          name,
          el("td", "font-mono", line.lots.map((l) => l.code).join(", ")),
          el("td", "text-right", formatKg(line.weight_kg)),
          el("td", "text-right whitespace-nowrap", formatVnd(line.unit_price)),
          el(
            "td",
            "text-right whitespace-nowrap",
            formatVnd(lineAmount(line.weight_kg, line.unit_price)),
          ),
          action,
        );
        return row;
      }),
    );
    if (lines.length === 0) {
      const cell = el("td", "text-center opacity-70", "Chưa có dòng nào");
      cell.colSpan = 7;
      const row = el("tr");
      row.append(cell);
      linesBody.append(row);
    }
    const sum = totals(lines);
    totalKg.textContent = `${formatKg(sum.kg)} kg`;
    totalAmount.textContent = formatVnd(sum.amount);
    saveButton.disabled = saving || lines.length === 0;
  }

  async function save(): Promise<void> {
    if (saving) return;
    if (pendingScans > 0)
      return showAlert(saveError, "Đang kiểm lô vừa quét, bấm lại sau giây lát");
    const result = buildIssueBody(buyer, channelSelect.value as Channel, lines, draft());
    if (!result.ok) return showAlert(saveError, result.message);
    saving = true;
    saveButton.disabled = true;
    showAlert(saveError, "");
    try {
      const issue = await api.post<{ id: number }>("/issues", result.body);
      window.location.assign(printPath(issue.id));
    } catch (error) {
      saving = false;
      saveButton.disabled = false;
      // Mất mạng giữa chừng thì không biết máy chủ đã lưu chưa: đừng bảo người dùng bấm lại ngay.
      showAlert(
        saveError,
        errorText(
          error,
          "Mất kết nối khi lưu. Mở «Phiếu xuất» xem phiếu đã có chưa rồi hãy lưu lại.",
        ),
      );
      // Lô vừa bị máy khác bán: tải lại danh sách để thấy đúng.
      if (error instanceof ApiRequestError && error.status === 409) void loadStock();
    }
  }

  // --------------------------------------------------------------------------- sự kiện

  const onEnter = (input: HTMLInputElement, run: () => void) => {
    input.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" || event.isComposing) return;
      event.preventDefault();
      run();
    });
  };

  onEnter(scanInput, () => {
    const raw = scanInput.value;
    scanInput.value = "";
    queueScan(raw);
  });
  onEnter(weightInput, () => {
    if (!takeStrayScan(weightInput)) addLine();
  });
  onEnter(priceInput, () => {
    if (!takeStrayScan(priceInput)) addLine();
  });
  onEnter(buyerSearch, () => {
    const found = data.buyers.filter((b) => matchesBuyer(b, buyerSearch.value));
    if (found.length === 1 && found[0]) {
      chooseBuyer(found[0]);
      focusScan();
    }
  });
  buyerSearch.addEventListener("input", renderBuyers);
  weightInput.addEventListener("input", renderWeight);
  priceInput.addEventListener("blur", () => {
    const price = parsePrice(priceInput.value);
    if (price !== null) priceInput.value = String(price);
  });
  find("buyer-change").addEventListener("click", () => chooseBuyer(null));
  find("add-line").addEventListener("click", addLine);
  saveButton.addEventListener("click", () => void save());
  channelSelect.addEventListener("change", focusScan);
  // Bấm chuột hoặc chạm vào chỗ không phải ô nhập thì trả focus về ô quét. Bấm bằng bàn phím
  // (detail = 0) giữ nguyên focus để còn Tab tiếp được.
  document.addEventListener("click", (event) => {
    if (event.detail === 0) return;
    const target = event.target;
    if (target instanceof Element && target.closest(`${EDITABLE}, label, a, summary`)) return;
    if (document.activeElement === buyerSearch) return;
    focusScan();
  });
  // Nút vừa bấm bị dựng lại thì focus rơi về body: gõ phím lúc đó (máy quét) vẫn vào ô quét.
  document.addEventListener("keydown", (event) => {
    if (document.activeElement === document.body && event.key.length === 1 && !event.ctrlKey) {
      focusScan();
    }
  });

  renderBuyers();
  renderChoices();
  renderLines();
  renderDraft();
  root.dataset.ready = "";
  focusScan();
}
