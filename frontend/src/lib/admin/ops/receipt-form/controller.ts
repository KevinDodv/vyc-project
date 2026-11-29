/** Dựng và điều khiển màn lập, sửa phiếu nhập quế (TK 6.2). Toàn bộ giao diện dựng trong một phần tử
 *  gốc; quy tắc nằm ở lines.ts, save.ts, suppliers.ts. TypeScript thuần, không framework. */

import { api as defaultApi } from "../../../../scripts/admin/api";
import { formatKg, formatVnd } from "../shared/format";
import { parseWeight } from "../shared/weight";
import { button, choiceClass, el, setMessage, step } from "./dom";
import {
  boardPrice,
  chooseGrade,
  chooseMaterial,
  commitEditor,
  deviationWarnings,
  type Editor,
  type EditorField,
  editLine,
  emptyEditor,
  gradePriceLabel,
  lineAmount,
  needsPriceBox,
  staleBanner,
  totals,
} from "./lines";
import {
  blockOnSave,
  createBody,
  MAX_NOTE,
  MAX_REASON,
  missingForSave,
  type PlotState,
  patchBody,
  printPath,
  saveErrorMessage,
  vnDate,
} from "./save";
import { type SupplierApi, supplierStep } from "./supplier-step";
import { defaultPlotId, plotLine } from "./suppliers";
import type { Boot, DraftLine, PlotOut, ReceiptSavedOut, SupplierOut } from "./types";

export type FormApi = SupplierApi & { patch: <T>(path: string, body: unknown) => Promise<T> };

export type FormDeps = {
  api: FormApi;
  navigate: (url: string) => void;
  searchDelayMs: number;
  now: () => Date;
};

const defaultDeps: FormDeps = {
  api: defaultApi,
  navigate: (url) => window.location.assign(url),
  searchDelayMs: 250,
  now: () => new Date(),
};

export function bindReceiptForm(root: HTMLElement, boot: Boot, deps: FormDeps = defaultDeps): void {
  const { api } = deps;
  const receipt = boot.receipt;

  let supplier: SupplierOut | null = null;
  let plots: PlotOut[] = [];
  let plot: PlotState = { kind: "idle" };
  let lines: DraftLine[] = receipt ? [...receipt.lines] : [];
  let editor: Editor = emptyEditor();
  let saving = false;
  let plotSequence = 0;

  // --------------------------------------------------------------------------- banner giá cũ
  const isToday = boot.priceDate === vnDate(deps.now()) || !receipt;
  const bannerText = staleBanner(boot.board, boot.priceDate, isToday);
  const banner = el("p", {
    class: "alert alert-warning alert-soft",
    attrs: { role: "status", "data-price-banner": true },
  });
  setMessage(banner, bannerText);

  // --------------------------------------------------------------------------- bước 2: đồi
  const plotView = step(2, "Chọn đồi quế", "plot");
  plotView.root.hidden = true;

  function drawPlots(): void {
    if (plot.kind === "failed") {
      plotView.root.hidden = false;
      numberSteps();
      plotView.body.replaceChildren(
        el("p", {
          class: "alert alert-error",
          text: "Chưa tải được đồi quế của người bán",
          attrs: { role: "alert" },
        }),
        button("Tải lại", {
          class: "btn btn-outline self-start",
          onClick: () => {
            if (supplier) void loadPlots(supplier);
          },
        }),
      );
      return;
    }
    // Chỉ hiện khi người bán có từ 2 đồi.
    plotView.root.hidden = !(plot.kind === "ready" && plot.count >= 2);
    numberSteps();
    if (plot.kind !== "ready") return;
    const selected = plot.selected;
    plotView.body.replaceChildren(
      el(
        "div",
        { class: "flex flex-wrap gap-3" },
        ...plots.map((item) =>
          button(
            "",
            {
              class: choiceClass(item.id === selected, "min-w-44"),
              attrs: { "aria-pressed": String(item.id === selected), "data-plot-id": item.id },
              onClick: () => {
                plot = { kind: "ready", count: plots.length, selected: item.id };
                drawPlots();
                drawFooter();
              },
            },
            el("span", { class: "text-lg font-bold", text: item.code }),
            el("span", { class: "text-sm font-normal opacity-80", text: plotLine(item) }),
          ),
        ),
      ),
    );
  }

  /** Không có bước đồi thì «Thêm dòng hàng» là bước 2. */
  function numberSteps(): void {
    lineView.badge.textContent = plotView.root.hidden ? "2" : "3";
  }

  async function loadPlots(target: SupplierOut): Promise<void> {
    const mine = ++plotSequence;
    plots = [];
    plot = { kind: "loading" };
    drawPlots();
    drawFooter();
    try {
      const found = await api.get<PlotOut[]>(`/suppliers/${target.id}/plots?status=ACTIVE`);
      if (mine !== plotSequence) return;
      plots = found;
      // Phiếu đang sửa giữ đúng đồi đang gắn (chưa gắn thì để trống, không tự gắn thay người dùng).
      const selected = receipt ? receipt.plotId : defaultPlotId(found);
      plot = { kind: "ready", count: found.length, selected };
    } catch {
      if (mine !== plotSequence) return;
      plot = { kind: "failed" };
    }
    drawPlots();
    drawFooter();
  }

  function selectSupplier(next: SupplierOut | null): void {
    supplier = next;
    // Chưa chọn người bán thì chỉ hiện bước 1 (mockup receipt-1); dòng đã nhập vẫn giữ.
    lineView.root.hidden = next === null;
    showError(null);
    if (next && next.plots_count > 0) {
      void loadPlots(next);
      return;
    }
    plotSequence += 1;
    plots = [];
    plot = next ? { kind: "ready", count: 0, selected: null } : { kind: "idle" };
    drawPlots();
    drawFooter();
  }

  // --------------------------------------------------------------------------- bước 3: dòng hàng
  const lineView = step(2, "Thêm dòng hàng", "lines");
  lineView.root.hidden = true;
  const materialBox = el("div", {
    class: "flex flex-wrap gap-3",
    attrs: { "data-materials": true },
  });
  const gradeBox = el("div", { class: "flex flex-wrap gap-3", attrs: { "data-grades": true } });
  const weight = el("input", {
    class: "input h-auto w-full py-3 text-right text-[32px] font-bold",
    attrs: {
      type: "text",
      inputmode: "decimal",
      autocomplete: "off",
      id: "rf-weight",
      "aria-describedby": "rf-weight-read rf-line-error",
    },
  });
  const weightRead = el("p", { class: "text-sm opacity-70", attrs: { id: "rf-weight-read" } });
  const price = el("input", {
    class: "input input-lg w-full max-w-xs text-right",
    attrs: { type: "text", inputmode: "numeric", autocomplete: "off", id: "rf-price" },
  });
  const priceLabel = el("span", { class: "font-semibold" });
  const priceBox = el(
    "label",
    { class: "flex flex-col gap-1", attrs: { "data-price-box": true } },
    priceLabel,
    price,
  );
  const addButton = button("", {
    class: "btn btn-secondary btn-lg h-auto py-4",
    onClick: () => commit(),
  });
  const removeButton = button("Xoá dòng", {
    class: "btn btn-error btn-outline btn-lg",
    onClick: () => {
      lines = lines.filter((line) => line.key !== editor.editingKey);
      resetEditor();
    },
  });
  const skipButton = button("Bỏ qua", {
    class: "btn btn-ghost btn-lg",
    onClick: () => resetEditor(),
  });
  const lineError = el("p", {
    class: "alert alert-error",
    attrs: { role: "alert", id: "rf-line-error" },
  });
  lineError.hidden = true;
  const warnings = el("div", {
    class: "flex flex-col gap-2",
    attrs: { "aria-live": "polite", "data-warnings": true },
  });
  const table = el("div", { class: "overflow-x-auto rounded-box border border-base-300" });
  const tableHint = el("p", {
    class: "text-sm opacity-70",
    text: "Bấm vào dòng để sửa hoặc xoá.",
  });

  function resetEditor(): void {
    editor = emptyEditor(editor.materialId, editor.gradeId);
    setMessage(lineError, null);
    drawEditor();
    drawTable();
    drawFooter();
    weight.focus();
  }

  function drawChoices(): void {
    const materials = boot.materials
      .filter((m) => m.status === "ACTIVE" || m.id === editor.materialId)
      .sort((a, b) => a.sort_order - b.sort_order || a.id - b.id);
    materialBox.replaceChildren(
      ...materials.map((material) =>
        button(
          "",
          {
            class: choiceClass(material.id === editor.materialId, "min-h-24 min-w-40"),
            attrs: { "aria-pressed": String(material.id === editor.materialId) },
            onClick: () => {
              editor = chooseMaterial(editor, material.id);
              setMessage(lineError, null);
              drawEditor();
            },
          },
          material.image_url
            ? el("img", {
                class: "h-12 w-12 object-contain",
                attrs: { src: material.image_url, alt: "" },
              })
            : null,
          el("span", { class: "text-lg font-bold", text: material.name }),
        ),
      ),
    );
    const grades = (boot.materials.find((m) => m.id === editor.materialId)?.grades ?? [])
      .filter((g) => g.status === "ACTIVE" || g.id === editor.gradeId)
      .sort((a, b) => a.rank - b.rank);
    gradeBox.replaceChildren(
      ...(grades.length === 0
        ? [el("p", { class: "opacity-70", text: "Chọn nguyên liệu để thấy hạng" })]
        : grades.map((grade) =>
            button(
              "",
              {
                class: choiceClass(grade.id === editor.gradeId, "min-w-36"),
                attrs: { "aria-pressed": String(grade.id === editor.gradeId) },
                onClick: () => {
                  editor = chooseGrade(editor, grade.id);
                  setMessage(lineError, null);
                  drawEditor();
                  (needsPriceBox(editor, boot.board) && !editor.price ? price : weight).focus();
                },
              },
              el("span", { class: "text-lg font-bold", text: grade.name }),
              el("span", {
                class: "text-sm font-normal opacity-80",
                text: gradePriceLabel(boot.board, grade.id, boot.priceDate),
              }),
            ),
          )),
    );
  }

  function drawWeightRead(): void {
    const parsed = parseWeight(weight.value);
    weightRead.textContent = parsed ? `Đọc là ${formatKg(parsed)} kg` : "";
  }

  function drawEditor(): void {
    drawChoices();
    weight.value = editor.weight;
    price.value = editor.price;
    drawWeightRead();
    priceBox.hidden = !needsPriceBox(editor, boot.board);
    priceLabel.textContent =
      editor.gradeId !== null && boardPrice(boot.board, editor.gradeId) === null
        ? "Đơn giá (đ/kg) — chưa có bảng giá, bắt buộc gõ"
        : "Đơn giá (đ/kg)";
    const editing = editor.editingKey !== null;
    addButton.textContent = editing ? "Cập nhật dòng (Enter)" : "+ Thêm dòng (Enter)";
    removeButton.hidden = !editing;
    skipButton.hidden = !editing;
  }

  const focusOf: Record<EditorField, () => HTMLElement | null> = {
    material: () => materialBox.querySelector("button"),
    grade: () => gradeBox.querySelector("button"),
    weight: () => weight,
    price: () => price,
  };

  function commit(): void {
    if (saving) return;
    const result = commitEditor(lines, editor, boot.materials, boot.board);
    if (!result.ok) {
      setMessage(lineError, result.message);
      focusOf[result.field]()?.focus();
      return;
    }
    lines = result.lines;
    editor = result.editor;
    showError(null);
    resetEditor();
  }

  function openLine(line: DraftLine, withPrice: boolean): void {
    if (saving) return;
    editor = editLine(line, boot.board, withPrice);
    setMessage(lineError, null);
    drawEditor();
    drawTable();
    drawFooter();
    (withPrice ? price : weight).focus();
    (withPrice ? price : weight).select();
  }

  function drawTable(): void {
    const flagged = deviationWarnings(lines, boot.board, boot.deviationPct);
    warnings.replaceChildren(
      ...flagged.map((warning) =>
        el("p", {
          class: "alert alert-warning alert-soft",
          text: `⚠ ${warning.text}`,
          attrs: { "data-price-warning": true },
        }),
      ),
    );
    tableHint.hidden = lines.length === 0;
    const headers = ["#", "Nguyên liệu", "Loại", "Số cân (kg)", "Đơn giá", "Thành tiền", ""];
    const rows = lines.map((line, index) => {
      const warned = flagged.some((w) => w.key === line.key);
      const editing = editor.editingKey === line.key;
      const row = el(
        "tr",
        {
          class: `cursor-pointer ${editing ? "bg-base-300" : warned ? "bg-warning/15" : ""}`,
          attrs: { "data-line": index + 1, "data-warned": warned || undefined },
          onClick: () => openLine(line, false),
        },
        el("td", { text: String(index + 1) }),
        el(
          "td",
          {},
          button(line.materialName, {
            class: "cursor-pointer text-left",
            attrs: { "aria-label": `Sửa dòng ${index + 1}: ${line.materialName}` },
          }),
        ),
        el("td", { text: line.gradeName }),
        el("td", { class: "text-right", text: formatKg(line.weightKg) }),
        el("td", { class: "text-right whitespace-nowrap", text: formatVnd(line.unitPrice) }),
        el("td", {
          class: "text-right whitespace-nowrap",
          text: formatVnd(lineAmount(line.weightKg, line.unitPrice)),
        }),
        el(
          "td",
          { class: "whitespace-nowrap" },
          button("Sửa giá", {
            class: "link link-secondary",
            onClick: (event) => {
              event.stopPropagation();
              openLine(line, true);
            },
          }),
        ),
      );
      return row;
    });
    if (rows.length === 0) {
      rows.push(
        el(
          "tr",
          {},
          el("td", {
            class: "text-center opacity-70",
            text: "Chưa có dòng nào",
            attrs: { colspan: headers.length },
          }),
        ),
      );
    }
    table.replaceChildren(
      el(
        "table",
        { class: "table", attrs: { "data-line-table": true } },
        el("thead", {}, el("tr", {}, ...headers.map((text) => el("th", { text })))),
        el("tbody", {}, ...rows),
      ),
    );
  }

  weight.addEventListener("input", () => {
    editor = { ...editor, weight: weight.value };
    drawWeightRead();
    setMessage(lineError, null);
    showError(null);
  });
  price.addEventListener("input", () => {
    editor = { ...editor, price: price.value };
    setMessage(lineError, null);
  });
  for (const input of [weight, price]) {
    input.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" || event.isComposing) return;
      event.preventDefault();
      commit();
    });
  }

  lineView.body.append(
    el(
      "div",
      { class: "flex flex-wrap gap-x-10 gap-y-3" },
      el(
        "div",
        { class: "flex flex-col gap-1" },
        el("span", { class: "font-semibold", text: "Nguyên liệu" }),
        materialBox,
      ),
      el(
        "div",
        { class: "flex flex-col gap-1" },
        el("span", { class: "font-semibold", text: "Hạng" }),
        gradeBox,
      ),
    ),
    priceBox,
    el(
      "div",
      { class: "flex flex-col gap-1" },
      el("label", { class: "font-semibold", text: "Số cân (kg)", attrs: { for: "rf-weight" } }),
      el(
        "div",
        { class: "flex flex-wrap items-center gap-3" },
        el("div", { class: "min-w-52 flex-1" }, weight),
        addButton,
        removeButton,
        skipButton,
      ),
      weightRead,
    ),
    lineError,
    warnings,
    table,
    tableHint,
  );

  // --------------------------------------------------------------------------- ghi chú, lý do
  const note = el("textarea", {
    class: "textarea w-full",
    attrs: { rows: 2, maxlength: MAX_NOTE, "aria-label": "Ghi chú", "data-note": true },
  });
  note.value = receipt?.note ?? "";
  const noteBox = el(
    "details",
    { attrs: { open: Boolean(receipt?.note) } },
    el("summary", { class: "cursor-pointer", text: "Thêm ghi chú" }),
    note,
  );
  lineView.body.append(noteBox);

  const reason = el("textarea", {
    class: "textarea w-full",
    attrs: { rows: 2, maxlength: MAX_REASON, id: "rf-reason" },
  });
  const reasonBox = el(
    "div",
    { class: "flex flex-col gap-1", attrs: { "data-reason-box": true } },
    el("label", {
      class: "font-semibold",
      text: "Lý do sửa (bắt buộc vì phiếu đã qua ngày lập) *",
      attrs: { for: "rf-reason" },
    }),
    reason,
  );
  reasonBox.hidden = !receipt?.needsReason;
  reason.addEventListener("input", () => showError(null));

  // --------------------------------------------------------------------------- chân màn: tổng, lưu
  const totalKg = el("p", { class: "text-3xl font-extrabold", attrs: { "data-total-kg": true } });
  const totalAmount = el("p", {
    class: "text-3xl font-extrabold",
    attrs: { "data-total-amount": true },
  });
  const saveError = el("p", {
    class: "alert alert-error",
    attrs: { role: "alert", "data-save-error": true },
  });
  saveError.hidden = true;
  const saveHint = el("p", { class: "text-sm opacity-70", attrs: { "data-save-hint": true } });
  const saveButton = button(receipt ? "💾 Lưu thay đổi và in" : "💾 Lưu và in", {
    class: "btn btn-secondary btn-lg h-auto px-8 py-4 text-xl",
    attrs: { "data-save": true },
    onClick: () => void save(),
  });

  function showError(message: string | null): void {
    setMessage(saveError, message);
  }

  function missing(): string | null {
    return missingForSave({
      hasSupplier: supplier !== null,
      plot,
      plotRequired: !receipt || lines.some((line) => line.id === null),
      lineCount: lines.length,
    });
  }

  function drawFooter(): void {
    const sum = totals(lines);
    totalKg.textContent = `${formatKg(sum.kg)} kg`;
    totalAmount.textContent = formatVnd(sum.amount);
    const reasonMissing = missing();
    saveButton.disabled = saving || reasonMissing !== null;
    saveHint.textContent = saving ? "Đang lưu…" : (reasonMissing ?? "");
  }

  async function save(): Promise<void> {
    if (saving || !supplier || missing()) return;
    const editingIndex = lines.findIndex((line) => line.key === editor.editingKey);
    const blocked = blockOnSave({
      editingLine: editingIndex < 0 ? null : editingIndex + 1,
      pendingWeight: editor.weight,
      needsReason: receipt?.needsReason ?? false,
      reason: reason.value,
    });
    if (blocked) {
      showError(blocked);
      return;
    }
    const plotId = plot.kind === "ready" ? plot.selected : null;
    const plotCount = plot.kind === "ready" ? plot.count : 0;
    saving = true;
    // Khoá cả phần nhập trong lúc gửi: sửa lúc này sẽ không vào phiếu đang lưu.
    content.inert = true;
    showError(null);
    drawFooter();
    try {
      const saved = receipt
        ? await api.patch<ReceiptSavedOut>(
            `/receipts/${receipt.id}`,
            patchBody({
              plotId,
              currentPlotId: receipt.plotId,
              note: note.value,
              reason: reason.value,
              lines,
            }),
          )
        : await api.post<ReceiptSavedOut>(
            "/receipts",
            createBody({
              supplierId: supplier.id,
              plotId: plotCount >= 2 ? plotId : null,
              note: note.value,
              lines,
            }),
          );
      // Giữ nút tắt: đã lưu rồi, bấm lần nữa là thành phiếu thứ hai.
      deps.navigate(printPath(saved.id));
    } catch (error) {
      saving = false;
      content.inert = false;
      showError(saveErrorMessage(error, !receipt));
      drawFooter();
    }
  }

  const footer = el(
    "div",
    { class: "fixed inset-x-0 bottom-0 z-20 border-t-2 border-secondary bg-base-100" },
    el(
      "div",
      { class: "mx-auto flex max-w-5xl flex-col gap-2 px-4 py-3" },
      saveError,
      el(
        "div",
        { class: "flex flex-wrap items-center gap-x-8 gap-y-2" },
        el("div", {}, el("p", { class: "text-sm opacity-70", text: "Tổng số cân" }), totalKg),
        el("div", {}, el("p", { class: "text-sm opacity-70", text: "Tổng tiền" }), totalAmount),
        el(
          "div",
          { class: "ml-auto flex flex-wrap items-center justify-end gap-3" },
          saveHint,
          el("a", {
            class: "btn btn-outline btn-secondary",
            text: "Phiếu hôm nay",
            attrs: { href: "/quan-ly/phieu-nhap" },
          }),
          saveButton,
        ),
      ),
    ),
  );

  const suppliers = supplierStep({
    role: boot.role,
    recent: boot.recent,
    communes: boot.communes,
    fixed: boot.supplier,
    api,
    searchDelayMs: deps.searchDelayMs,
    onSelect: selectSupplier,
  });
  const content = el(
    "div",
    { class: "flex flex-col gap-4 pb-48" },
    banner,
    suppliers.root,
    plotView.root,
    lineView.root,
    reasonBox,
  );
  root.replaceChildren(content, footer);
  drawEditor();
  drawTable();
  drawFooter();
  if (!boot.supplier) suppliers.focus();
}
