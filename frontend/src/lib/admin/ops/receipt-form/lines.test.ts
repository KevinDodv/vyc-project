import { describe, expect, it } from "vitest";
import {
  chooseGrade,
  chooseMaterial,
  commitEditor,
  deviationWarnings,
  type Editor,
  editLine,
  emptyEditor,
  gradePriceLabel,
  lineAmount,
  MAX_LINES,
  needsPriceBox,
  priceDeviates,
  resolveEditor,
  staleBanner,
  totals,
} from "./lines";
import { BOARD, line, MATERIALS } from "./testing";

const editor = (over: Partial<Editor> = {}): Editor => ({ ...emptyEditor(1, 11), ...over });

describe("BR-04 thành tiền và tổng", () => {
  it("BR-04 AC-01: 120,5 kg × 45.000 = 5.422.500 đ", () => {
    expect(lineAmount("120.50", 45000)).toBe(5_422_500);
  });

  it("BR-04: nửa đồng làm tròn lên, không sai số số thực", () => {
    expect(lineAmount("0.05", 10)).toBe(1); // 0,5 đ
    expect(lineAmount("0.49", 1)).toBe(0);
    expect(lineAmount("1.15", 30)).toBe(35); // 34,5 đ; số thực cho 34,499…
    expect(lineAmount("99999999.99", 1)).toBe(100_000_000);
  });

  it("BR-04: tổng kg cộng chính xác, tổng tiền là tổng các thành tiền đã làm tròn", () => {
    const lines = [
      line({ key: 1, weightKg: "120.50", unitPrice: 45000 }),
      line({ key: 2, weightKg: "45.00", unitPrice: 38000 }),
      line({ key: 3, weightKg: "18.20", unitPrice: 18000 }),
    ];
    expect(totals(lines)).toEqual({ kg: "183.70", amount: 7_460_100 });
    expect(totals([line({ weightKg: "0.10" }), line({ weightKg: "0.20" })]).kg).toBe("0.30");
    expect(totals([])).toEqual({ kg: "0.00", amount: 0 });
  });
});

describe("BR-04 cảnh báo giá lệch", () => {
  it("BR-04: chỉ cảnh báo khi lệch QUÁ ngưỡng, cả cao lẫn thấp", () => {
    expect(priceDeviates(54000, 45000, 20)).toBe(false); // đúng 20%
    expect(priceDeviates(54001, 45000, 20)).toBe(true);
    expect(priceDeviates(36000, 45000, 20)).toBe(false);
    expect(priceDeviates(35999, 45000, 20)).toBe(true);
    expect(priceDeviates(99000, null, 20)).toBe(false);
  });

  it("BR-04: ngưỡng lấy từ cấu hình, câu cảnh báo ghi dòng, giá và giá bảng", () => {
    const lines = [
      line({ key: 5, unitPrice: 45000 }),
      line({ key: 9, gradeId: 12, gradeName: "Loại 2", unitPrice: 52000 }),
    ];
    expect(deviationWarnings(lines, BOARD, 20)).toEqual([
      {
        key: 9,
        text:
          "Dòng 2 (Vỏ quế Loại 2): giá 52.000 đ/kg lệch hơn 20% so với bảng giá " +
          "(38.000 đ/kg). Vẫn lưu được.",
      },
    ]);
    expect(deviationWarnings(lines, BOARD, 50)).toEqual([]);
  });
});

describe("BR-04 giá cũ", () => {
  const cell = (gradeId: number, effectiveDate: string | null) => ({
    gradeId,
    price: effectiveDate ? 1000 : null,
    effectiveDate,
  });

  it("BR-04: đủ giá của ngày phiếu hoặc chưa từng có giá thì không có banner", () => {
    expect(staleBanner([cell(1, "2026-11-20"), cell(2, null)], "2026-11-20")).toBeNull();
  });

  it("BR-04: mọi giá đều cũ", () => {
    expect(staleBanner([cell(1, "2026-11-19"), cell(2, "2026-11-19")], "2026-11-20")).toBe(
      "Chưa có giá hôm nay, đang dùng giá ngày 19/11",
    );
  });

  it("BR-04: chỉ một số hạng dùng giá cũ", () => {
    expect(staleBanner([cell(1, "2026-11-20"), cell(2, "2026-11-18")], "2026-11-20")).toBe(
      "Một số hạng chưa có giá hôm nay, đang dùng giá cũ (gần nhất ngày 18/11)",
    );
  });

  it("BR-04: phiếu ngày trước nói theo ngày phiếu", () => {
    expect(staleBanner([cell(1, "2026-11-17")], "2026-11-18", false)).toBe(
      "Chưa có giá ngày 18/11, đang dùng giá ngày 17/11",
    );
  });

  it("nhãn giá dưới nút hạng", () => {
    expect(gradePriceLabel(BOARD, 11, "2026-11-20")).toBe("45.000 đ/kg");
    expect(gradePriceLabel(BOARD, 11, "2026-11-21")).toBe("45.000 đ/kg (20/11)");
    expect(gradePriceLabel(BOARD, 13, "2026-11-20")).toBe("Chưa có giá");
  });
});

describe("thêm, sửa dòng", () => {
  it("AC-01: lấy giá bảng, số cân «120,5» thành «120.50»", () => {
    expect(resolveEditor(editor({ weight: "120,5" }), MATERIALS, BOARD)).toEqual({
      ok: true,
      line: {
        materialId: 1,
        materialName: "Vỏ quế",
        gradeId: 11,
        gradeName: "Loại 1",
        weightKg: "120.50",
        unitPrice: 45000,
      },
    });
  });

  it.each([
    [{ materialId: null, gradeId: null, weight: "1" }, "material"],
    [{ gradeId: null, weight: "1" }, "grade"],
    [{ weight: "" }, "weight"],
    [{ weight: "0" }, "weight"],
    [{ weight: "1.234" }, "weight"],
    [{ weight: "1", priceOpen: true, price: "45,5" }, "price"],
  ] as const)("thiếu hoặc sai %o thì báo ở ô %s", (over, field) => {
    expect(resolveEditor(editor(over), MATERIALS, BOARD)).toMatchObject({ ok: false, field });
  });

  it("BR-04: hạng chưa từng có giá thì bắt gõ đơn giá", () => {
    const state = editor({ gradeId: 13, weight: "10" });
    expect(needsPriceBox(state, BOARD)).toBe(true);
    expect(resolveEditor(state, MATERIALS, BOARD)).toEqual({
      ok: false,
      field: "price",
      message: "Hạng này chưa có giá, hãy gõ đơn giá",
    });
    expect(resolveEditor({ ...state, price: "30.000" }, MATERIALS, BOARD)).toMatchObject({
      ok: true,
      line: { unitPrice: 30000 },
    });
  });

  it("ô giá đang mở mà để trống thì quay về giá bảng", () => {
    const state = editor({ weight: "1", priceOpen: true, price: "" });
    expect(resolveEditor(state, MATERIALS, BOARD)).toMatchObject({
      ok: true,
      line: { unitPrice: 45000 },
    });
  });

  it("AC-02: ba dòng ba loại, giữ nguyên liệu và hạng, xoá số cân sau mỗi dòng", () => {
    let lines = [] as ReturnType<typeof line>[];
    let state = emptyEditor();
    for (const [gradeId, weight] of [
      [11, "10"],
      [12, "20"],
      [13, "30"],
    ] as const) {
      state = chooseGrade(chooseMaterial(state, 1), gradeId);
      const result = commitEditor(lines, { ...state, weight, price: "9000" }, MATERIALS, BOARD);
      if (!result.ok) throw new Error(result.message);
      lines = result.lines;
      state = result.editor;
      expect(state).toEqual(emptyEditor(1, gradeId));
    }
    expect(lines.map((l) => [l.key, l.gradeName, l.weightKg])).toEqual([
      [1, "Loại 1", "10.00"],
      [2, "Loại 2", "20.00"],
      [3, "Loại 3", "30.00"],
    ]);
  });

  it("đổi hạng thì bỏ giá đã gõ; đổi nguyên liệu bỏ cả hạng, giữ số cân", () => {
    const state = editor({ weight: "5", price: "1", priceOpen: true });
    expect(chooseGrade(state, 12)).toMatchObject({ price: "", priceOpen: false, weight: "5" });
    expect(chooseGrade(state, 11)).toBe(state);
    expect(chooseMaterial(state, 2)).toMatchObject({ gradeId: null, price: "", weight: "5" });
  });

  it("sửa dòng: số cân hiện kiểu gõ lại được, giá khác bảng thì mở ô giá và giữ nguyên", () => {
    const old = line({ key: 4, id: 77, weightKg: "1180.50", unitPrice: 41000 });
    const state = editLine(old, BOARD);
    expect(state).toMatchObject({ weight: "1180,5", price: "41.000", priceOpen: true });
    const result = commitEditor([old], { ...state, weight: "1181" }, MATERIALS, BOARD);
    expect(result).toMatchObject({
      ok: true,
      lines: [{ key: 4, id: 77, weightKg: "1181.00", unitPrice: 41000 }],
    });
  });

  it("sửa dòng giá bằng bảng: ô giá đóng, trừ khi bấm «Sửa giá»", () => {
    expect(editLine(line(), BOARD).priceOpen).toBe(false);
    expect(editLine(line(), BOARD, true)).toMatchObject({ priceOpen: true, price: "45.000" });
  });

  it(`quá ${MAX_LINES} dòng thì chặn thêm, vẫn sửa được dòng có sẵn`, () => {
    const lines = Array.from({ length: MAX_LINES }, (_, i) => line({ key: i + 1 }));
    expect(commitEditor(lines, editor({ weight: "1" }), MATERIALS, BOARD).ok).toBe(false);
    expect(commitEditor(lines, editor({ weight: "1", editingKey: 3 }), MATERIALS, BOARD).ok).toBe(
      true,
    );
  });
});
