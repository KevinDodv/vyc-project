// Danh sách mã đã quét và cách trình bày kết quả kiểm kê (TK 6.5, AC-07).
import { describe, expect, it } from "vitest";
import { addScan, MAX_CODE_LENGTH, MAX_CODES, resultView, type StocktakeResponse } from "./model";

const LOT = { code: "NL-2611-0009", material: "Quế vụn", grade: "Loại 1", weight_kg: "18.20" };

function response(over: Partial<StocktakeResponse> = {}): StocktakeResponse {
  return { matched: [], missing: [], unexpected: [], ...over };
}

describe("danh sách mã đã quét", () => {
  it("chuẩn hoá mã rồi thêm vào cuối, không sửa mảng cũ", () => {
    const codes = ["NL-2611-0001"];
    expect(addScan(codes, "  nl-2611-0002\r")).toEqual({
      kind: "added",
      code: "NL-2611-0002",
      codes: ["NL-2611-0001", "NL-2611-0002"],
    });
    expect(codes).toEqual(["NL-2611-0001"]);
  });

  it("mã trùng (khác hoa thường) không thêm và có báo", () => {
    expect(addScan(["NL-2611-0001"], "nl-2611-0001")).toEqual({
      kind: "rejected",
      message: "Mã NL-2611-0001 đã quét rồi, không thêm nữa",
    });
  });

  it("chuỗi rỗng thì bỏ qua", () => {
    expect(addScan([], "  \t ")).toEqual({ kind: "empty" });
  });

  it("mã lạ không đúng khuôn vẫn nhận, để API báo", () => {
    expect(addScan([], "abc").kind).toBe("added");
  });

  it("chặn mã dài hơn giới hạn của API", () => {
    expect(addScan([], "A".repeat(MAX_CODE_LENGTH)).kind).toBe("added");
    expect(addScan([], "A".repeat(MAX_CODE_LENGTH + 1)).kind).toBe("rejected");
  });

  it("chặn khi đã đủ số mã tối đa của một lần gửi", () => {
    const full = Array.from({ length: MAX_CODES }, (_, i) => `NL-${i}`);
    expect(addScan(full.slice(1), "NL-MOI").kind).toBe("added");
    expect(addScan(full, "NL-MOI").kind).toBe("rejected");
  });
});

describe("kết quả kiểm kê", () => {
  it("AC-07: 10 lô trong kho, quét 9: báo thiếu 1 lô kèm mã", () => {
    const matched = Array.from({ length: 9 }, (_, i) => `NL-2611-000${i}`);
    const view = resultView(response({ matched, missing: [LOT] }));
    expect(view.matchedMessage).toBeNull();
    expect(view.groups).toEqual([
      {
        tone: "missing",
        title: "Thiếu 1 lô",
        items: ["NL-2611-0009 (Quế vụn Loại 1, 18,2 kg)"],
      },
    ]);
    expect(view.stats.map((stat) => stat.value)).toEqual([10, 9, 1, 0]);
  });

  it("thiếu đứng trước thừa, mỗi mã thừa kèm lý do", () => {
    const view = resultView(
      response({
        missing: [LOT],
        unexpected: [
          { code: "NL-2611-9999", reason: "NOT_FOUND" },
          { code: "NL-2611-0001", reason: "SOLD" },
          { code: "NL-2611-0002", reason: "RESERVED" },
          { code: "NL-2611-0003", reason: "USED" },
          { code: "NL-2611-0004", reason: "CANCELLED" },
        ],
      }),
    );
    expect(view.groups.map((group) => group.tone)).toEqual(["missing", "unexpected"]);
    expect(view.groups[1]).toEqual({
      tone: "unexpected",
      title: "Thừa / lạ 5 mã",
      items: [
        "NL-2611-9999: Không có trong hệ thống",
        "NL-2611-0001: Đã bán",
        "NL-2611-0002: Đang giữ cho lệnh sản xuất",
        "NL-2611-0003: Đã dùng cho sản xuất",
        "NL-2611-0004: Đã huỷ",
      ],
    });
    // Mã thừa không tính vào số lô theo hệ thống.
    expect(view.stats.map((stat) => stat.value)).toEqual([1, 0, 1, 5]);
  });

  it("không thiếu, không thừa: báo Khớp, không có nhóm nào", () => {
    const view = resultView(response({ matched: ["NL-1", "NL-2"] }));
    expect(view.matchedMessage).toBe("Khớp: đủ 2 lô trong kho");
    expect(view.groups).toEqual([]);
    expect(view.stats.every((stat) => stat.tone === null)).toBe(true);
  });
});
