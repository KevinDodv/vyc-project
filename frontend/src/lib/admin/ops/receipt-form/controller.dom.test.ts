// @vitest-environment happy-dom
// Luồng bấm trên màn phiếu nhập, API giả.
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiRequestError } from "../../../../scripts/admin/api";
import { bindReceiptForm, type FormDeps } from "./controller";
import { boot, line, plot, supplier } from "./testing";
import type { Boot } from "./types";

const NOW = new Date("2026-11-20T03:00:00Z");

function mount(
  over: Partial<Boot> = {},
  api: Partial<Record<"get" | "post" | "patch", unknown>> = {},
) {
  const root = document.createElement("div");
  document.body.replaceChildren(root);
  const calls = {
    get: vi.fn((api.get ?? (async () => [])) as (path: string) => Promise<unknown>),
    post: vi.fn(
      (api.post ?? (async () => ({ id: 42 }))) as (p: string, b: unknown) => Promise<unknown>,
    ),
    patch: vi.fn(
      (api.patch ?? (async () => ({ id: 5 }))) as (p: string, b: unknown) => Promise<unknown>,
    ),
  };
  const navigate = vi.fn();
  bindReceiptForm(root, boot(over), {
    api: calls as unknown as FormDeps["api"],
    navigate,
    searchDelayMs: 0,
    now: () => NOW,
  });
  return { root, calls, navigate };
}

const $ = <T extends HTMLElement = HTMLElement>(selector: string): T => {
  const found = document.querySelector<T>(selector);
  if (!found) throw new Error(`Không thấy ${selector}`);
  return found;
};
const byText = (text: string, scope = "body"): HTMLButtonElement => {
  const found = Array.from($(scope).querySelectorAll("button")).find((b) =>
    b.textContent?.startsWith(text),
  );
  if (!found) throw new Error(`Không thấy nút ${text}`);
  return found;
};
function type(selector: string, value: string): void {
  const input = $<HTMLInputElement>(selector);
  input.value = value;
  input.dispatchEvent(new Event("input", { bubbles: true }));
}
function enter(selector: string): void {
  $(selector).dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
}
const tick = () => new Promise((resolve) => setTimeout(resolve, 5));
const saveButton = () => $<HTMLButtonElement>("[data-save]");
const rows = () => document.querySelectorAll("[data-line]");

function addLine(grade: string, weight: string): void {
  byText("Vỏ quế", "[data-materials]").click();
  byText(grade, "[data-grades]").click();
  type("#rf-weight", weight);
  enter("#rf-weight");
}

afterEach(() => vi.restoreAllMocks());

describe("màn lập phiếu nhập", () => {
  it("ô tìm người bán tự focus, lưới ghi tên, thôn và tag «Hàng chung»", () => {
    mount({ recent: [supplier(), supplier({ id: 2, name: "Thương lái B", kind: "TRADER" })] });
    expect(document.activeElement).toBe($("[data-supplier-search]"));
    expect($('[data-supplier-id="1"]').textContent).toContain("Thôn 3, Châu Quế");
    expect($('[data-supplier-id="1"]').textContent).not.toContain("Hàng chung");
    expect($('[data-supplier-id="2"]').textContent).toContain("Hàng chung");
    expect($("[data-step-lines]").hidden).toBe(true); // chưa chọn người bán
    expect(saveButton().disabled).toBe(true);
  });

  it("AC-01: chọn A → Vỏ quế → Loại 1 → 120,5 → Enter → Lưu → sang trang in", async () => {
    const { calls, navigate } = mount({}, { get: async () => [plot(1, { is_default: true })] });
    $('[data-supplier-id="1"]').click();
    await tick();
    expect($("[data-step-plot]").hidden).toBe(true); // 1 đồi: không hỏi
    expect($("[data-step-lines] .badge").textContent).toBe("2");
    addLine("Loại 1", "120,5");
    expect($("[data-total-kg]").textContent).toBe("120,5 kg");
    expect($("[data-total-amount]").textContent).toBe("5.422.500 đ");
    expect($<HTMLInputElement>("#rf-weight").value).toBe("");
    saveButton().click();
    saveButton().click(); // bấm đúp không thành hai phiếu
    await tick();
    expect(calls.post).toHaveBeenCalledTimes(1);
    expect(calls.post).toHaveBeenCalledWith("/receipts", {
      supplier_id: 1,
      note: null,
      lines: [{ material_id: 1, grade_id: 11, weight_kg: "120.50", unit_price: 45000 }],
    });
    expect(navigate).toHaveBeenCalledWith("/quan-ly/phieu-nhap/42/in");
    expect(saveButton().disabled).toBe(true);
  });

  it("từ 2 đồi: hiện bước chọn đồi, chọn sẵn đồi mặc định, gửi đồi đã bấm", async () => {
    const { calls } = mount(
      { recent: [supplier({ plots_count: 2 })] },
      { get: async () => [plot(1, { is_default: true }), plot(2)] },
    );
    $('[data-supplier-id="1"]').click();
    await tick();
    expect($("[data-step-plot]").hidden).toBe(false);
    expect($('[data-plot-id="1"]').getAttribute("aria-pressed")).toBe("true");
    expect($("[data-step-lines] .badge").textContent).toBe("3");
    $('[data-plot-id="2"]').click();
    addLine("Loại 1", "1");
    saveButton().click();
    await tick();
    expect(calls.post.mock.calls[0]?.[1]).toMatchObject({ plot_id: 2 });
  });

  it("không tải được đồi thì chặn lưu và cho tải lại", async () => {
    let fail = true;
    mount(
      {},
      {
        get: async () => {
          if (fail) throw new Error("mạng");
          return [plot(1)];
        },
      },
    );
    $('[data-supplier-id="1"]').click();
    addLine("Loại 1", "1");
    await tick();
    expect(saveButton().disabled).toBe(true);
    fail = false;
    byText("Tải lại").click();
    await tick();
    expect(saveButton().disabled).toBe(false);
  });

  it("sửa, xoá dòng; số cân gõ dở chặn lưu", async () => {
    const { calls } = mount({ recent: [supplier({ plots_count: 0 })] });
    $('[data-supplier-id="1"]').click();
    addLine("Loại 1", "10");
    addLine("Loại 2", "20");
    ($('[data-line="1"]') as HTMLElement).click();
    expect($<HTMLInputElement>("#rf-weight").value).toBe("10");
    saveButton().click();
    expect($("[data-save-error]").textContent).toContain("Đang sửa dòng 1");
    type("#rf-weight", "11");
    byText("Cập nhật dòng").click();
    expect($('[data-line="1"]').textContent).toContain("11");
    ($('[data-line="2"]') as HTMLElement).click();
    byText("Xoá dòng").click();
    expect(rows()).toHaveLength(1);
    type("#rf-weight", "7");
    saveButton().click();
    expect($("[data-save-error]").textContent).toContain("chưa thêm vào phiếu");
    expect(calls.post).not.toHaveBeenCalled();
  });

  it("«Sửa giá» lệch quá 20% thì cảnh báo vàng, vẫn lưu được", async () => {
    const { calls } = mount({ recent: [supplier({ plots_count: 0 })] });
    $('[data-supplier-id="1"]').click();
    addLine("Loại 2", "45");
    expect(document.querySelector("[data-price-warning]")).toBeNull();
    byText("Sửa giá", "[data-line-table]").click();
    expect(document.activeElement).toBe($("#rf-price"));
    type("#rf-price", "52000");
    enter("#rf-price");
    expect($("[data-price-warning]").textContent).toContain("52.000 đ/kg lệch hơn 20%");
    expect($("[data-total-amount]").textContent).toBe("2.340.000 đ");
    saveButton().click();
    await tick();
    expect(calls.post).toHaveBeenCalledTimes(1);
  });

  it("chưa từng có giá: ô đơn giá hiện ra, bắt buộc gõ", () => {
    mount();
    byText("Vỏ quế", "[data-materials]").click();
    byText("Loại 3", "[data-grades]").click();
    expect($("[data-price-box]").hidden).toBe(false);
    type("#rf-weight", "5");
    enter("#rf-weight");
    expect(rows()).toHaveLength(0);
    expect($("#rf-line-error").textContent).toContain("chưa có giá");
    type("#rf-price", "30.000");
    enter("#rf-price");
    expect(rows()).toHaveLength(1);
  });

  it("banner giá ngày cũ", () => {
    mount({ board: [{ gradeId: 11, price: 45000, effectiveDate: "2026-11-19" }] });
    expect($("[data-price-banner]").textContent).toBe(
      "Chưa có giá hôm nay, đang dùng giá ngày 19/11",
    );
  });

  it("lỗi của máy chủ hiện nguyên câu, sửa rồi lưu lại được", async () => {
    mount(
      { recent: [supplier({ plots_count: 0 })] },
      {
        post: async () => {
          throw new ApiRequestError(409, "SUPPLIER_INVALID", "Người bán đã ngừng dùng");
        },
      },
    );
    $('[data-supplier-id="1"]').click();
    addLine("Loại 1", "1");
    saveButton().click();
    await tick();
    expect($("[data-save-error]").textContent).toBe("Người bán đã ngừng dùng");
    expect(saveButton().disabled).toBe(false);
  });

  it("tìm người bán: kết quả cũ về muộn không đè kết quả mới", async () => {
    const waiting: Array<(value: unknown) => void> = [];
    mount({}, { get: () => new Promise((resolve) => waiting.push(resolve)) });
    type("[data-supplier-search]", "h");
    await tick();
    type("[data-supplier-search]", "hung");
    await tick();
    const page = (name: string) => ({ items: [supplier({ id: 8, name })], total: 1 });
    waiting[1]?.(page("Hùng"));
    waiting[0]?.(page("Hà"));
    await tick();
    expect($("[data-supplier-grid]").textContent).toContain("Hùng");
    expect($("[data-supplier-grid]").textContent).not.toContain("Hà");
  });

  it("AC-04: người bán mới → chọn bằng nút → được chọn ngay, mang tag hàng chung", async () => {
    const created = {
      ...supplier({ id: 9, name: "Hộ C", approved: false, stream: "GENERAL", plots_count: 0 }),
      notices: [],
    };
    const { calls } = mount(
      {},
      { post: async () => created, get: async () => ({ items: [], total: 0 }) },
    );
    byText("+ Người bán mới").click();
    expect($("[data-new-hint]").textContent).toContain("hàng chung");
    expect($("[data-new-hint]").textContent).toContain("duyệt sau");
    type("[data-new-name]", "Hộ C");
    byText("Hộ dân", "[data-new-kind]").click();
    byText("Châu Quế", "[data-new-commune]").click();
    byText("Lưu và chọn").click();
    expect(calls.post).not.toHaveBeenCalled(); // thiếu thôn
    byText("Thôn 3", "[data-new-village]").click();
    byText("Lưu và chọn").click();
    await tick();
    expect(calls.post).toHaveBeenCalledWith("/suppliers", {
      name: "Hộ C",
      kind: "FARMER",
      area_id: 31,
    });
    expect($("[data-supplier-chosen]").textContent).toContain("Hộ C");
    expect($('[data-stream-tag="GENERAL"]').textContent).toBe("Hàng chung · chờ duyệt");
  });

  it("xã chưa có thôn thì báo nhờ chủ thêm", () => {
    mount();
    byText("+ Người bán mới").click();
    byText("Mậu A", "[data-new-commune]").click();
    expect(document.body.textContent).toContain("Xã Mậu A chưa có thôn");
  });
});

describe("màn sửa phiếu nhập", () => {
  const editing = (needsReason: boolean, plotId: number | null = 1): Partial<Boot> => ({
    supplier: supplier({ plots_count: 2 }),
    recent: [],
    receipt: {
      id: 5,
      code: "PN-261120-001",
      receiptDate: "2026-11-20",
      plotId,
      note: "ghi chú cũ",
      needsReason,
      lines: [line({ id: 77 })],
    },
  });
  const plots = async () => [plot(1, { is_default: true }), plot(2)];

  it("người bán cố định; PATCH giữ id lô, đổi đồi mới gửi plot_id", async () => {
    const { calls, navigate } = mount(editing(false), { get: plots });
    await tick();
    expect(document.body.textContent).not.toContain("Đổi người bán");
    expect($<HTMLTextAreaElement>("[data-note]").value).toBe("ghi chú cũ");
    $('[data-plot-id="2"]').click();
    addLine("Loại 2", "3");
    saveButton().click();
    await tick();
    expect(calls.patch).toHaveBeenCalledWith("/receipts/5", {
      plot_id: 2,
      note: "ghi chú cũ",
      lines: [
        { id: 77, material_id: 1, grade_id: 11, weight_kg: "10.00", unit_price: 45000 },
        { material_id: 1, grade_id: 12, weight_kg: "3.00", unit_price: 38000 },
      ],
    });
    expect(navigate).toHaveBeenCalledWith("/quan-ly/phieu-nhap/5/in");
  });

  it("phiếu chưa gắn đồi: không tự gắn; thêm dòng mới thì phải chọn đồi", async () => {
    const { calls } = mount(editing(false, null), { get: plots });
    await tick();
    saveButton().click();
    await tick();
    expect(calls.patch.mock.calls[0]?.[1]).not.toHaveProperty("plot_id");

    mount(editing(false, null), { get: plots });
    await tick();
    addLine("Loại 2", "3");
    expect(saveButton().disabled).toBe(true);
    expect($("[data-save-hint]").textContent).toBe("Chọn đồi quế");
  });

  it("BR-05: phiếu ngày trước bắt ghi lý do", async () => {
    const { calls } = mount(editing(true), { get: plots });
    await tick();
    expect($("[data-reason-box]").hidden).toBe(false);
    saveButton().click();
    expect($("[data-save-error]").textContent).toContain("lý do");
    expect(calls.patch).not.toHaveBeenCalled();
    type("#rf-reason", "cân lại");
    saveButton().click();
    await tick();
    expect(calls.patch.mock.calls[0]?.[1]).toMatchObject({ reason: "cân lại" });
  });
});
