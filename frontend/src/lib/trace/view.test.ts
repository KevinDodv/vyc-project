import { describe, expect, it } from "vitest";
import { pushTraceScan } from "./event";
import { DEMO_TRACES } from "./fixtures";
import { getTrace, isDemoEnabled } from "./source";
import { chooseView, formatDate, MESSAGES, scanWarning } from "./view";

const request = new Request("http://localhost/q/DEMO-OK");

async function demoView(code: string) {
  const outcome = await getTrace(code, request, true);
  return chooseView(outcome.kind === "ok" ? outcome.data : null);
}

describe("chọn trường hợp hiển thị (TK 8.4)", () => {
  it("mã không tồn tại", async () => {
    expect(await demoView("ABCDEFGHJK")).toEqual({
      kind: "message",
      result: "NOT_FOUND",
      message: MESSAGES.NOT_FOUND,
    });
  });

  it.each([
    ["DEMO-UNASSIGNED", "UNASSIGNED"],
    ["DEMO-VOID", "VOID"],
  ] as const)("%s chỉ có thông báo", async (code, status) => {
    expect(await demoView(code)).toEqual({
      kind: "message",
      result: status,
      message: MESSAGES[status],
    });
  });

  it("DEMO-RECALLED: thu hồi, kèm thông tin sản phẩm", async () => {
    const view = await demoView("DEMO-RECALLED");
    expect(view).toMatchObject({ kind: "recalled", message: MESSAGES.RECALLED, warning: null });
    expect(view.kind === "recalled" && view.data.product.name).toBeTruthy();
  });

  it("DEMO-OK: đầy đủ, chỉ hộ đã đồng ý, tối đa 3 ảnh đồi", async () => {
    const view = await demoView("DEMO-OK");
    if (view.kind !== "genuine") throw new Error(view.kind);
    expect(view.warning).toBeNull();
    expect(view.farmerNames).toEqual(["Hộ mẫu đồng ý công khai"]);
    expect(view.area?.years).toBe("2012–2016");
    expect(view.area?.photos).toHaveLength(3);
  });

  it("IN_STOCK cũng hiện đầy đủ; địa danh trùng và ảnh thừa bị bỏ", () => {
    const base = DEMO_TRACES.get("DEMO-OK");
    if (base?.status !== "ISSUED" || !base.material_area) throw new Error("fixture");
    const { photos } = base.material_area;
    const view = chooseView({
      ...base,
      status: "IN_STOCK",
      material_area: {
        ...base.material_area,
        places: ["Xã A", "Xã A"],
        planting_year_from: 2014,
        planting_year_to: 2014,
        photos: [...photos, ...photos],
      },
    });
    if (view.kind !== "genuine") throw new Error(view.kind);
    expect(view.area).toMatchObject({ places: ["Xã A"], years: "2014" });
    expect(view.area?.photos).toHaveLength(3);
  });

  it("DEMO-MANYSCAN: thêm dòng cảnh báo", async () => {
    const view = await demoView("DEMO-MANYSCAN");
    expect(view).toMatchObject({
      kind: "genuine",
      warning:
        "Mã này đã được quét 25 lần, lần đầu ngày 20/10/2026. Nếu bạn vừa mua mới, hãy liên hệ chúng tôi.",
    });
  });

  it("DEMO-NOAREA: ẩn khối Vùng nguyên liệu", async () => {
    expect(await demoView("DEMO-NOAREA")).toMatchObject({
      kind: "genuine",
      area: null,
      farmerNames: [],
    });
  });

  it("trạng thái lạ không được coi là chính hãng", () => {
    expect(chooseView({ status: "KHAC" } as never)).toMatchObject({ result: "NOT_FOUND" });
  });
});

describe("BR-18 cảnh báo quét", () => {
  const scan = { first_scanned_at: null, warning_threshold: 20 };

  it("bằng ngưỡng chưa cảnh báo, vượt mới cảnh báo", () => {
    expect(scanWarning({ ...scan, count: 20 })).toBeNull();
    expect(scanWarning({ ...scan, count: 21 })).toContain("quét 21 lần.");
  });
});

describe("formatDate", () => {
  it("ngày giữ nguyên, thời điểm quy về giờ Việt Nam", () => {
    expect(formatDate("2026-10-05")).toBe("05/10/2026");
    expect(formatDate("2026-10-19T18:00:00Z")).toBe("20/10/2026");
  });
});

describe("bật dữ liệu mẫu", () => {
  it("chỉ khi dev hoặc TRACE_DEMO=1", () => {
    expect(isDemoEnabled(true, undefined)).toBe(true);
    expect(isDemoEnabled(false, "1")).toBe(true);
    for (const flag of [undefined, "", "0", "true"]) {
      expect(isDemoEnabled(false, flag)).toBe(false);
    }
  });

  it("không bật thì mọi mã, kể cả sai định dạng, đều «chưa mở»", async () => {
    for (const code of [...DEMO_TRACES.keys(), "ABCDEFGHJK", null]) {
      expect(await getTrace(code, request, false)).toEqual({ kind: "closed" });
    }
  });

  it("bật mà mã ngoài danh sách mẫu hoặc sai định dạng thì không tồn tại", async () => {
    for (const code of ["ABCDEFGHJK", null]) {
      expect(await getTrace(code, request, true)).toEqual({ kind: "not_found" });
    }
  });
});

describe("BR-17 DTO công khai", () => {
  it("dữ liệu mẫu không có trường cấm", () => {
    const keys = new Set<string>();
    JSON.stringify([...DEMO_TRACES.values()], (key, value) => {
      keys.add(key);
      return value;
    });
    for (const key of keys) {
      expect(key).not.toMatch(/price|cost|yield|trader|customer|buyer|vendor|receipt|issue_|phone/);
    }
  });
});

describe("sự kiện trace_scan", () => {
  it("tạo dataLayer khi chưa có", () => {
    const target: { dataLayer?: unknown[] } = {};
    pushTraceScan(target, { result: "NOT_FOUND" });
    expect(target.dataLayer).toEqual([{ event: "trace_scan", sku: null, result: "NOT_FOUND" }]);
  });

  it("nối vào dataLayer có sẵn", () => {
    const target = { dataLayer: [{ event: "khac" }] as unknown[] };
    pushTraceScan(target, { sku: "SKU-1", result: "ISSUED" });
    expect(target.dataLayer).toHaveLength(2);
    expect(target.dataLayer[1]).toEqual({ event: "trace_scan", sku: "SKU-1", result: "ISSUED" });
  });
});
