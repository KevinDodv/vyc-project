import { describe, expect, it } from "vitest";
import {
  availableLots,
  buildIssueBody,
  buildLine,
  buildMaterials,
  type Draft,
  defaultChannel,
  duplicateProblem,
  gradeTag,
  type Lot,
  lineAmount,
  lotProblem,
  type MaterialChoice,
  matchesBuyer,
  parsePrice,
  ratioText,
  sellRatio,
  totals,
} from "./model";

const VO: MaterialChoice = {
  id: 1,
  name: "Vỏ quế",
  grades: [
    { id: 11, rank: 1, name: "Loại 1", price: 60000 },
    { id: 12, rank: 2, name: "Loại 2", price: 50000 },
  ],
  ranks: { 11: 1, 12: 2 },
};

function lot(code: string, over: Partial<Lot> = {}): Lot {
  return {
    id: 1,
    code,
    receipt_id: 1,
    receipt_code: "PN-261120-001",
    receipt_date: "2026-11-20",
    supplier_id: 1,
    supplier_name: "Hộ A",
    material_id: 1,
    material_name: "Vỏ quế",
    grade_id: 12,
    grade_name: "Loại 2",
    weight_kg: "1250.00",
    plot_id: null,
    stream: "GENERAL",
    status: "IN_STOCK",
    ...over,
  };
}

function draft(over: Partial<Draft> = {}): Draft {
  return {
    material: VO,
    grade: VO.grades[1] ?? null,
    lots: [lot("NL-2611-0001")],
    weight: "1180",
    price: "50000",
    ...over,
  };
}

const buyer = { id: 7, name: "Công ty Xuất khẩu Quế", kind: "EXPORTER", phone: "0900" };

describe("AC-06 tỷ lệ cân bán / cân mua", () => {
  it("1.250 kg mua, 1.180 kg bán là 94,4%", () => {
    expect(ratioText("1180.00", [lot("L1")])).toBe(
      "Cân lúc mua 1.250 kg → cân lúc bán 1.180 kg (94,4%)",
    );
  });

  it("cộng cân mua của mọi lô trong dòng, làm tròn nửa lên một số lẻ", () => {
    const lots = [lot("A", { weight_kg: "30.00" }), lot("B", { weight_kg: "15.00" })];
    expect(ratioText("42.50", lots)).toContain("(94,4%)");
    expect(sellRatio("1.00", "8.00")).toBe("12,5");
    expect(sellRatio("100.05", "100.00")).toBe("100,1"); // 100,05% làm tròn lên
    expect(sellRatio("1.00", "0.00")).toBeNull();
    expect(ratioText("1.00", [])).toBeNull();
  });
});

describe("BR-07 quét trùng và lô không xuất được", () => {
  it("lô đã ở dòng đang soạn hoặc dòng đã thêm đều báo đã quét", () => {
    const added = buildLine(draft({ lots: [lot("L1")] }));
    if (!added.ok) throw new Error(added.message);
    expect(duplicateProblem("L1", [added.line], [])).toBe("Lô L1 đã quét trong phiếu này (dòng 1)");
    expect(duplicateProblem("L2", [added.line], [lot("L2")])).toBe("Lô L2 đã quét trong phiếu này");
    expect(duplicateProblem("L3", [added.line], [lot("L2")])).toBeNull();
  });

  it("lô đã bán, đã huỷ, khác nguyên liệu bị từ chối; khác hạng thì được", () => {
    expect(lotProblem(lot("L1", { status: "SOLD" }), VO)).toBe("Lô L1 đã bán");
    expect(lotProblem(lot("L1", { status: "CANCELLED" }), VO)).toBe("Lô L1 đã huỷ");
    expect(lotProblem(lot("L1", { material_id: 2, material_name: "Quế vụn" }), VO)).toContain(
      "Quế vụn",
    );
    expect(lotProblem(lot("L1", { grade_id: 11 }), VO)).toBeNull();
  });

  it("danh sách lô bỏ lô đã vào dòng, giữ thứ tự API", () => {
    const added = buildLine(draft({ lots: [lot("B")] }));
    if (!added.ok) throw new Error(added.message);
    const stock = [lot("A"), lot("B"), lot("C")];
    expect(availableLots(stock, [added.line]).map((l) => l.code)).toEqual(["A", "C"]);
  });

  it("nhãn «mua là loại N» chỉ khi khác loại bán", () => {
    expect(gradeTag(lot("A", { grade_id: 11 }), VO, 12)).toBe("mua là loại 1");
    expect(gradeTag(lot("A"), VO, 12)).toBeNull();
  });
});

describe("gom dòng thành phiếu", () => {
  it("gom nhiều lô vào một dòng, cộng tổng, dựng body gửi API", () => {
    const first = buildLine(
      draft({
        lots: [lot("A", { weight_kg: "30.00" }), lot("B", { weight_kg: "15.00" })],
        weight: "42,5",
        price: "50.000",
      }),
    );
    const second = buildLine(draft({ lots: [lot("C")], weight: "1180" }));
    if (!first.ok || !second.ok) throw new Error("dòng hợp lệ");
    const lines = [first.line, second.line];
    expect(totals(lines)).toEqual({ kg: "1222.50", amount: 61_125_000 });
    const empty = draft({ lots: [], weight: "" });
    expect(buildIssueBody(buyer, "EXPORTER", lines, empty)).toEqual({
      ok: true,
      body: {
        kind: "DRY_CINNAMON",
        customer_id: 7,
        channel: "EXPORTER",
        lines: [
          {
            material_id: 1,
            grade_id: 12,
            weight_kg: "42.50",
            unit_price: 50000,
            lot_codes: ["A", "B"],
          },
          {
            material_id: 1,
            grade_id: 12,
            weight_kg: "1180.00",
            unit_price: 50000,
            lot_codes: ["C"],
          },
        ],
      },
    });
  });

  it("báo ô sai khi dòng thiếu dữ liệu", () => {
    const field = (over: Partial<Draft>) => {
      const result = buildLine(draft(over));
      return result.ok ? null : result.field;
    };
    expect(field({ grade: null })).toBe("material");
    expect(field({ lots: [] })).toBe("scan");
    expect(field({ weight: "0" })).toBe("weight");
    expect(field({ price: "" })).toBe("price");
  });

  it("không lưu khi thiếu người mua, chưa có dòng, hoặc còn dòng đang soạn", () => {
    const added = buildLine(draft());
    if (!added.ok) throw new Error(added.message);
    const empty = draft({ lots: [], weight: "" });
    expect(buildIssueBody(null, "OTHER", [added.line], empty).ok).toBe(false);
    expect(buildIssueBody(buyer, "OTHER", [], empty).ok).toBe(false);
    expect(buildIssueBody(buyer, "OTHER", [added.line], draft()).ok).toBe(false);
  });
});

describe("số, giá và người mua", () => {
  it("thành tiền làm tròn nửa đồng lên (BR-04)", () => {
    expect(lineAmount("0.01", 50)).toBe(1);
    expect(lineAmount("0.01", 49)).toBe(0);
    expect(lineAmount("99999999.99", 1000)).toBe(99_999_999_990);
  });

  it("đơn giá chỉ nhận số đồng nguyên", () => {
    expect(parsePrice("50.000")).toBe(50000);
    expect(parsePrice(" 50000 ")).toBe(50000);
    for (const bad of ["", "1.5", "50,000", "-1", "1e3", "1000000001"]) {
      expect(parsePrice(bad)).toBeNull();
    }
  });

  it("kênh mặc định theo kiểu khách (TK 6.3)", () => {
    expect(defaultChannel("EXPORTER")).toBe("EXPORTER");
    expect(defaultChannel("RETAIL")).toBe("DIRECT");
    expect(defaultChannel("MARKETPLACE")).toBe("OTHER");
  });

  it("tìm người mua không cần gõ dấu", () => {
    expect(matchesBuyer(buyer, "xuat khau")).toBe(true);
    expect(matchesBuyer(buyer, "0900")).toBe(true);
    expect(matchesBuyer(buyer, "đại lý")).toBe(false);
  });

  it("chỉ giữ nguyên liệu, hạng đang dùng; giá 0 coi như chưa có", () => {
    const grade = (id: number, rank: number, status: string) => ({
      id,
      material_id: 1,
      rank,
      name: `Loại ${rank}`,
      status,
    });
    const material = {
      id: 1,
      code: "VQ",
      name: "Vỏ quế",
      goods_type_id: 1,
      image_url: null,
      sort_order: 1,
      status: "ACTIVE",
      grades: [grade(12, 2, "ACTIVE"), grade(11, 1, "ACTIVE"), grade(13, 3, "INACTIVE")],
      created_at: "",
      updated_at: "",
    };
    const cell = {
      grade_id: 11,
      grade_rank: 1,
      grade_name: "Loại 1",
      material_id: 1,
      material_code: "VQ",
      material_name: "Vỏ quế",
      buy_price: 1,
      sell_price: 0,
      effective_date: null,
    };
    const [choice] = buildMaterials([material], [cell]);
    expect(choice?.grades.map((g) => [g.id, g.price])).toEqual([
      [11, null],
      [12, null],
    ]);
    expect(choice?.ranks[13]).toBe(3);
  });
});
