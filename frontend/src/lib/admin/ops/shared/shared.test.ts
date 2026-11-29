import { encode } from "uqr";
import { afterEach, describe, expect, it, vi } from "vitest";
import { formatDate, formatKg, formatVnd } from "./format";
import { DEFAULT_LABEL_SIZE, printedQrMm, wrapText } from "./lot-label";
import { loadPrintSettings } from "./print-settings";
import { QR_BORDER, qrPath } from "./qr";
import { normalizeScanCode } from "./scan";
import { parseWeight } from "./weight";

describe("parseWeight", () => {
  it.each([
    ["120,5", "120.50"],
    ["120.5", "120.50"],
    ["1180", "1180.00"],
    ["1.180", "1.18"],
    ["1,180", "1.18"],
    [" 42,5 ", "42.50"],
    ["007", "7.00"],
    ["0,05", "0.05"],
    ["99999999,99", "99999999.99"],
  ])("«%s» → %s", (raw, expected) => {
    expect(parseWeight(raw)).toBe(expected);
  });

  it.each([
    "",
    "   ",
    "abc",
    "12kg",
    "1.180,5",
    "1,180.5",
    "1 180",
    "120,",
    ",5",
    "-3",
    "+3",
    "1e3",
    "0",
    "0,00",
    "1.185",
    "100000000",
  ])("«%s» → null", (raw) => {
    expect(parseWeight(raw)).toBeNull();
  });
});

describe("định dạng", () => {
  it("formatKg: chấm nghìn, phẩy thập phân, bỏ số 0 thừa", () => {
    expect(formatKg("1180.50")).toBe("1.180,5");
    expect(formatKg("1250.00")).toBe("1.250");
    expect(formatKg("0.05")).toBe("0,05");
    expect(formatKg("12345678.99")).toBe("12.345.678,99");
    expect(formatKg("-3.50")).toBe("-3,5");
    expect(formatKg(183.7)).toBe("183,7");
    expect(formatKg("")).toBe("—");
    expect(formatKg(null)).toBe("—");
    expect(formatKg("abc")).toBe("—");
    expect(formatKg(Number.NaN)).toBe("—");
  });
  it("formatVnd", () => {
    expect(formatVnd(5422500)).toBe("5.422.500 đ");
    expect(formatVnd(0)).toBe("0 đ");
    expect(formatVnd(-1000)).toBe("-1.000 đ");
    expect(formatVnd(undefined)).toBe("—");
    expect(formatVnd(1.5)).toBe("—");
  });
  it("formatDate", () => {
    expect(formatDate("2026-11-20")).toBe("20/11/2026");
    expect(formatDate("hôm nay")).toBe("hôm nay");
  });
});

describe("normalizeScanCode", () => {
  it("trim, chữ hoa, bỏ ký tự điều khiển của máy quét", () => {
    expect(normalizeScanCode("  nl-2611-0007\r\n")).toBe("NL-2611-0007");
    expect(normalizeScanCode("\u0002NL-2611-0007\t")).toBe("NL-2611-0007");
    expect(normalizeScanCode(" \n")).toBe("");
  });
});

describe("QR và tem", () => {
  it("mã lô ra QR phiên bản 1 (21 ô) cộng viền, mức M", () => {
    const qr = qrPath("NL-2611-0007");
    expect(qr.size).toBe(21 + 2 * QR_BORDER);
    expect(qr.path.startsWith(`M${QR_BORDER} ${QR_BORDER}h7v1h-7z`)).toBe(true);
  });
  it("đường vẽ SVG tô đúng từng ô đen của ma trận QR", () => {
    for (const code of ["NL-2611-0007", "NL-2611-123456789012"]) {
      const { data } = encode(code, { ecc: "M", border: QR_BORDER });
      const drawn = data.map((row) => row.map(() => false));
      for (const [, x, y, width] of qrPath(code).path.matchAll(/M(\d+) (\d+)h(\d+)v1h-\d+z/g)) {
        for (let i = 0; i < Number(width); i += 1) {
          const row = drawn[Number(y)];
          if (row) row[Number(x) + i] = true;
        }
      }
      expect(drawn).toEqual(data);
    }
  });
  it("tem 40 × 30 mm và lớn hơn: mã QR ≥ 18 mm; nhỏ hơn thì không đạt", () => {
    const modules = qrPath("NL-2611-0007").size;
    expect(printedQrMm(DEFAULT_LABEL_SIZE, modules)).toBeGreaterThanOrEqual(18);
    expect(printedQrMm({ width_mm: 50, height_mm: 30 }, modules)).toBeGreaterThanOrEqual(18);
    expect(printedQrMm({ width_mm: 35, height_mm: 22 }, modules)).toBeLessThan(18);
  });
  it("wrapText: ngắt theo từ, cắt từ quá dài, thừa dòng thì «…»", () => {
    expect(wrapText("Gia đình (đồi nhà)", 13, 2)).toEqual(["Gia đình (đồi", "nhà)"]);
    expect(wrapText("abcdefghij", 4, 3)).toEqual(["abcd", "efgh", "ij"]);
    expect(wrapText("Hợp tác xã nông lâm nghiệp Châu Quế Thượng", 13, 2)).toEqual([
      "Hợp tác xã",
      "nông lâm…",
    ]);
    expect(wrapText("", 13, 2)).toEqual([]);
  });
});

describe("loadPrintSettings", () => {
  const request = new Request("http://site.test/quan-ly/phieu-nhap/1/in");
  it("lấy khổ phiếu và khổ tem từ cài đặt", async () => {
    const body = { print_format: "THERMAL_80", label_size: { width_mm: 50, height_mm: 30 } };
    const fetcher = vi.fn(async () => new Response(JSON.stringify(body), { status: 200 }));
    expect(await loadPrintSettings(request, fetcher)).toEqual({ ...body, fallback: false });
    expect(String((fetcher.mock.calls[0] as unknown[])[0])).toContain("/api/v1/settings");
  });
  it("API lỗi: dùng mặc định A5, 40 × 30 và đánh dấu fallback", async () => {
    const fetcher = vi.fn(async () => new Response("", { status: 503 }));
    expect(await loadPrintSettings(request, fetcher)).toEqual({
      print_format: "A5",
      label_size: DEFAULT_LABEL_SIZE,
      fallback: true,
    });
  });
});

describe("beep", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("không có Web Audio thì trả false, không ném lỗi", async () => {
    vi.stubGlobal("AudioContext", undefined);
    const { beepOk, beepError } = await import("./beep");
    expect(beepOk()).toBe(false);
    expect(beepError()).toBe(false);
  });

  it("bíp sai dài và trầm hơn bíp đúng, dùng chung một AudioContext", async () => {
    const played: { frequency: number; seconds: number }[] = [];
    let created = 0;
    class FakeAudioContext {
      state = "running";
      currentTime = 0;
      destination = {};
      constructor() {
        created += 1;
      }
      createGain() {
        return { gain: { value: 0 }, connect: () => {} };
      }
      createOscillator() {
        const tone = { frequency: 0, seconds: 0 };
        const frequency = { value: 0 };
        return {
          type: "sine",
          frequency,
          connect: () => {},
          start: () => {},
          stop: (at: number) => {
            tone.frequency = frequency.value;
            tone.seconds = at;
            played.push(tone);
          },
        };
      }
    }
    vi.stubGlobal("AudioContext", FakeAudioContext);
    const { beepOk, beepError } = await import("./beep");
    expect(beepOk()).toBe(true);
    expect(beepError()).toBe(true);
    expect(created).toBe(1);
    const [ok, error] = played;
    expect(error?.seconds).toBeGreaterThan((ok?.seconds ?? 0) * 3);
    expect(error?.frequency).toBeLessThan(ok?.frequency ?? 0);
  });
});
