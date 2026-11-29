/** Bước 1 «Chọn người bán»: ô tìm, lưới nút, form «Người bán mới», người bán đã chọn. */

import { button, choiceClass, el, setMessage, step } from "./dom";
import { saveErrorMessage } from "./save";
import {
  areaLine,
  CONTROLLED_TAG,
  EMPTY_NEW_SUPPLIER,
  GENERAL_TAG,
  isGeneral,
  type NewSupplier,
  newSupplierBody,
  searchPath,
} from "./suppliers";
import type { Commune, Role, SupplierOut, SupplierPage, SupplierSavedOut } from "./types";

export type SupplierApi = {
  get: <T>(path: string) => Promise<T>;
  post: <T>(path: string, body: unknown) => Promise<T>;
};

type Options = {
  role: Role;
  recent: SupplierOut[];
  communes: Commune[];
  /** Phiếu đang sửa: người bán cố định, không đổi được. */
  fixed: SupplierOut | null;
  api: SupplierApi;
  searchDelayMs: number;
  /** null: bỏ chọn để chọn người khác. */
  onSelect: (supplier: SupplierOut | null) => void;
};

const KINDS = [
  { value: "FAMILY", label: "Gia đình" },
  { value: "FARMER", label: "Hộ dân" },
  { value: "TRADER", label: "Thương lái" },
] as const;

function streamTag(supplier: SupplierOut): HTMLElement {
  const general = isGeneral(supplier);
  const pending = general && !supplier.approved ? " · chờ duyệt" : "";
  return el("span", {
    class: `badge ${general ? "badge-info" : "badge-success"}`,
    text: general ? `${GENERAL_TAG}${pending}` : CONTROLLED_TAG,
    attrs: { "data-stream-tag": general ? "GENERAL" : "CONTROLLED" },
  });
}

export function supplierStep(options: Options) {
  const { api } = options;
  const view = step(1, "Chọn người bán", "supplier");
  const alert = el("p", { class: "alert alert-warning alert-soft", attrs: { role: "status" } });
  alert.hidden = true;

  // --------------------------------------------------------------------------- tìm và lưới nút
  const search = el("input", {
    class: "input input-lg w-full",
    attrs: {
      type: "search",
      autocomplete: "off",
      placeholder: "Gõ vài chữ đầu tên người bán (không cần dấu)…",
      "aria-label": "Tìm người bán",
      "data-supplier-search": true,
    },
  });
  const status = el("p", { class: "text-sm opacity-70", attrs: { "aria-live": "polite" } });
  const grid = el("div", {
    class: "grid grid-cols-[repeat(auto-fill,minmax(170px,1fr))] gap-3",
    attrs: { "data-supplier-grid": true },
  });
  const addNew = button("+ Người bán mới", {
    class: "btn btn-outline btn-secondary btn-lg self-start",
    onClick: () => openForm(),
  });
  const picker = el("div", { class: "flex flex-col gap-3" }, search, status, grid, addNew);
  const chosen = el("div", {
    class: "flex flex-wrap items-center justify-between gap-3",
    attrs: { "data-supplier-chosen": true },
  });

  function drawGrid(items: SupplierOut[]): void {
    grid.replaceChildren(
      ...items.map((supplier) =>
        button(
          "",
          {
            class: choiceClass(false, "min-h-28"),
            attrs: { "data-supplier-id": supplier.id },
            onClick: () => select(supplier),
          },
          el("span", { class: "text-lg font-bold", text: supplier.name }),
          el("span", { class: "text-sm font-normal opacity-70", text: areaLine(supplier) }),
          isGeneral(supplier) &&
            el("span", { class: "badge badge-info badge-sm", text: GENERAL_TAG }),
        ),
      ),
    );
  }

  let sequence = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  async function runSearch(q: string): Promise<void> {
    const mine = ++sequence;
    try {
      const page = await api.get<SupplierPage>(searchPath(q));
      if (mine !== sequence) return; // đã gõ tiếp: bỏ kết quả cũ
      drawGrid(page.items);
      const more = page.total - page.items.length;
      if (page.items.length === 0) {
        status.textContent = q.trim() ? "Không thấy người bán nào khớp" : "Chưa có người bán";
      } else {
        status.textContent = more > 0 ? `Còn ${more} người nữa, gõ thêm để thu hẹp` : "";
      }
    } catch (error) {
      if (mine !== sequence) return;
      drawGrid([]);
      status.textContent = saveErrorMessage(error, false);
    }
  }

  search.addEventListener("input", () => {
    clearTimeout(timer);
    // Kết quả đang bay thuộc chữ cũ: bỏ ngay, không đợi hết thời gian chờ.
    sequence += 1;
    timer = setTimeout(() => void runSearch(search.value), options.searchDelayMs);
  });

  // --------------------------------------------------------------------------- đã chọn
  function select(supplier: SupplierOut, notice: string | null = null): void {
    chosen.replaceChildren(
      el(
        "div",
        { class: "flex flex-col items-start gap-1" },
        el("p", { class: "text-2xl font-bold", text: supplier.name }),
        el("p", { class: "opacity-70", text: `${areaLine(supplier)} · ${supplier.code}` }),
        streamTag(supplier),
      ),
    );
    if (!options.fixed) {
      chosen.append(
        button("Đổi người bán", {
          class: "btn btn-outline btn-secondary btn-lg",
          onClick: () => showPicker(),
        }),
      );
    }
    setMessage(alert, notice);
    view.heading.textContent = "Chọn người bán";
    view.body.replaceChildren(alert, chosen);
    options.onSelect(supplier);
  }

  function showPicker(): void {
    setMessage(alert, null);
    view.heading.textContent = "Chọn người bán";
    view.body.replaceChildren(picker);
    options.onSelect(null);
    search.focus();
  }

  // --------------------------------------------------------------------------- người bán mới
  function openForm(): void {
    let draft: NewSupplier = { ...EMPTY_NEW_SUPPLIER };
    let sending = false;
    const error = el("p", { class: "alert alert-error", attrs: { role: "alert" } });
    error.hidden = true;
    const name = el("input", {
      class: "input input-lg w-full",
      attrs: { type: "text", maxlength: 200, autocomplete: "off", "data-new-name": true },
    });
    name.value = search.value.trim();
    const choices = el("div", { class: "flex flex-col gap-3" });

    const group = (
      label: string,
      hook: string,
      items: ReadonlyArray<{ label: string; selected: boolean; pick: () => void }>,
    ): HTMLElement =>
      el(
        "div",
        { class: "flex flex-col gap-1", attrs: { role: "group", "aria-label": label } },
        el("span", { class: "font-semibold", text: `${label} *` }),
        el(
          "div",
          { class: "flex flex-wrap gap-2", attrs: { [`data-new-${hook}`]: true } },
          ...items.map((item) =>
            button(item.label, {
              class: choiceClass(item.selected, "min-h-12 text-base"),
              attrs: { "aria-pressed": String(item.selected) },
              onClick: () => {
                item.pick();
                drawChoices();
              },
            }),
          ),
        ),
      );

    function drawChoices(): void {
      const commune = options.communes.find((c) => c.id === draft.communeId);
      const villages = (commune?.villages ?? []).map((village) => ({
        label: village.name,
        selected: draft.villageId === village.id,
        pick: () => {
          draft = { ...draft, villageId: village.id };
        },
      }));
      if (commune && draft.kind === "TRADER") {
        villages.unshift({
          label: "Cả xã",
          selected: draft.villageId === null,
          pick: () => {
            draft = { ...draft, villageId: null };
          },
        });
      }
      choices.replaceChildren(
        group(
          "Kiểu",
          "kind",
          KINDS.map((kind) => ({
            label: kind.label,
            selected: draft.kind === kind.value,
            pick: () => {
              draft = { ...draft, kind: kind.value };
            },
          })),
        ),
        group(
          "Xã",
          "commune",
          options.communes.map((c) => ({
            label: c.name,
            selected: draft.communeId === c.id,
            pick: () => {
              if (draft.communeId !== c.id) draft = { ...draft, communeId: c.id, villageId: null };
            },
          })),
        ),
      );
      if (!commune) return;
      choices.append(
        villages.length > 0
          ? group("Thôn", "village", villages)
          : el("p", {
              class: "alert alert-warning alert-soft",
              text: `Xã ${commune.name} chưa có thôn. Nhờ chủ doanh nghiệp thêm thôn ở «Địa bàn».`,
            }),
      );
    }

    const submit = button("Lưu và chọn người bán này", {
      class: "btn btn-secondary btn-lg",
      onClick: () => void send(),
    });

    async function send(): Promise<void> {
      if (sending) return;
      const result = newSupplierBody({ ...draft, name: name.value });
      if (!result.ok) {
        setMessage(error, result.message);
        return;
      }
      sending = true;
      submit.disabled = true;
      setMessage(error, null);
      try {
        const saved = await api.post<SupplierSavedOut>("/suppliers", result.body);
        // Đã bấm «Huỷ» trong lúc chờ: người bán vẫn được tạo nhưng không tự chọn.
        if (!submit.isConnected) return;
        search.value = "";
        void runSearch("");
        select(saved, (saved.notices ?? []).map((n) => n.message).join(". ") || null);
      } catch (cause) {
        setMessage(error, saveErrorMessage(cause, false));
        sending = false;
        submit.disabled = false;
      }
    }

    name.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" || event.isComposing) return;
      event.preventDefault();
      void send();
    });

    drawChoices();
    view.heading.textContent = "Người bán mới";
    view.body.replaceChildren(
      el("p", {
        class: "alert alert-info alert-soft",
        text:
          options.role === "OWNER"
            ? "Người bán mới là hàng chung. Muốn tính vùng kiểm soát thì thêm đồi quế và đổi luồng ở «Người bán & đồi quế»."
            : "Người bán mới là hàng chung. Chủ doanh nghiệp duyệt sau; duyệt xong mới tính vùng kiểm soát.",
        attrs: { "data-new-hint": true },
      }),
      el(
        "label",
        { class: "flex flex-col gap-1" },
        el("span", { class: "font-semibold", text: "Tên người bán *" }),
        name,
      ),
      choices,
      error,
      el(
        "div",
        { class: "flex flex-wrap gap-3" },
        submit,
        button("Huỷ", {
          class: "btn btn-outline btn-secondary btn-lg",
          onClick: () => showPicker(),
        }),
      ),
    );
    name.focus();
  }

  if (options.fixed) {
    select(options.fixed);
  } else {
    view.body.replaceChildren(picker);
    drawGrid(options.recent);
    if (options.recent.length === 0) status.textContent = "Chưa có người bán";
  }

  return { root: view.root, focus: () => search.focus() };
}
