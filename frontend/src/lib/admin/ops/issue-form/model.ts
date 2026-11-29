/** Phần thuần của màn lập phiếu xuất quế khô (TK 6.3, BR-06, BR-07, AC-06; task #118).
 *  Tính tiền và số cân bằng BigInt trên «phần trăm kg» (API nhận đúng 2 số lẻ), không dùng số thực.
 *  Quyền và trạng thái lô do API quyết; kiểm ở đây chỉ để báo sớm lúc quét. */

import type { components } from "../../../api/v1";
import { formatDate, formatKg } from "../shared/format";
import { parseWeight } from "../shared/weight";

type MaterialOut = components["schemas"]["MaterialOut"];
type PriceCellOut = components["schemas"]["PriceCellOut"];
type CustomerOut = components["schemas"]["CustomerOut"];
export type IssueBody = components["schemas"]["IssueIn"];
export type Channel = NonNullable<IssueBody["channel"]>;
/** Lô trong danh sách tồn. Bản của OWNER có thêm giá mua, màn này không dùng tới. */
export type Lot = components["schemas"]["MaterialLotOut"];

export const MAX_PRICE = 1_000_000_000;

export const CHANNEL_LABEL: Record<Channel, string> = {
  DIRECT: "Bán trực tiếp",
  WEBSITE: "Website",
  SHOPEE: "Shopee",
  TIKTOK: "TikTok",
  LAZADA: "Lazada",
  FACEBOOK_ZALO: "Facebook / Zalo",
  AGENT: "Đại lý",
  CORPORATE: "Quà tặng DN",
  EXPORTER: "DN xuất khẩu",
  OTHER: "Khác",
};

/** Khớp `DEFAULT_CHANNELS` của backend (TK 6.3). «Sàn» chưa biết sàn nào nên để «Khác». */
const DEFAULT_CHANNELS: Record<string, Channel> = {
  EXPORTER: "EXPORTER",
  AGENT: "AGENT",
  CORPORATE: "CORPORATE",
  RETAIL: "DIRECT",
  MARKETPLACE: "OTHER",
};

export function defaultChannel(customerKind: string): Channel {
  return DEFAULT_CHANNELS[customerKind] ?? "OTHER";
}

export type Buyer = { id: number; name: string; kind: string; phone: string };

export function toBuyers(customers: readonly CustomerOut[]): Buyer[] {
  return customers
    .filter((c) => c.status === "ACTIVE")
    .map((c) => ({ id: c.id, name: c.name, kind: c.kind, phone: c.phone ?? "" }));
}

/** Chữ thường, bỏ dấu tiếng Việt: gõ «xuat khau» vẫn ra «Xuất khẩu». */
function fold(text: string): string {
  return text.toLocaleLowerCase("vi").normalize("NFD").replace(/\p{M}/gu, "").replaceAll("đ", "d");
}

export function matchesBuyer(buyer: Buyer, query: string): boolean {
  return fold(`${buyer.name} ${buyer.phone}`).includes(fold(query.trim()));
}

/** `price`: giá bán hiệu lực hôm nay, `null` khi chưa có (giá 0 coi như chưa có, giống API). */
export type GradeChoice = { id: number; rank: number; name: string; price: number | null };
export type MaterialChoice = {
  id: number;
  name: string;
  /** Hạng đang dùng, để bấm chọn loại bán. */
  grades: GradeChoice[];
  /** Bậc của mọi hạng (cả hạng đã ngừng): lô cũ vẫn cần nhãn «mua là loại N». */
  ranks: Record<number, number>;
};

export function buildMaterials(
  materials: readonly MaterialOut[],
  prices: readonly PriceCellOut[],
): MaterialChoice[] {
  const sell = new Map(prices.map((p) => [p.grade_id, p.sell_price || null]));
  return materials
    .filter((m) => m.status === "ACTIVE")
    .sort((a, b) => a.sort_order - b.sort_order || a.id - b.id)
    .map((m) => ({
      id: m.id,
      name: m.name,
      grades: m.grades
        .filter((g) => g.status === "ACTIVE")
        .sort((a, b) => a.rank - b.rank)
        .map((g) => ({ id: g.id, rank: g.rank, name: g.name, price: sell.get(g.id) ?? null })),
      ranks: Object.fromEntries(m.grades.map((g) => [g.id, g.rank])),
    }))
    .filter((m) => m.grades.length > 0);
}

/** Nhãn xám khi lô mua ở hạng khác loại đang bán (TK 6.3). Cùng hạng thì không có nhãn. */
export function gradeTag(lot: Lot, material: MaterialChoice, saleGradeId: number): string | null {
  if (lot.grade_id === saleGradeId) return null;
  const rank = material.ranks[lot.grade_id];
  return rank === undefined ? `mua là ${lot.grade_name}` : `mua là loại ${rank}`;
}

export function lotSubtitle(lot: Lot): string {
  return `${lot.grade_name} · ${formatKg(lot.weight_kg)} kg · ${formatDate(lot.receipt_date)}`;
}

// ----------------------------------------------------------------------------- số

/** «1180.50» → 118050 (đơn vị 0,01 kg). Chỉ nhận chuỗi của API hoặc của `parseWeight`. */
function toCents(weightKg: string): bigint {
  const [integer = "0", fraction = ""] = weightKg.split(".");
  return BigInt(integer) * 100n + BigInt(fraction.padEnd(2, "0").slice(0, 2));
}

function fromCents(cents: bigint): string {
  return `${cents / 100n}.${String(cents % 100n).padStart(2, "0")}`;
}

export function sumKg(weights: readonly string[]): string {
  return fromCents(weights.reduce((total, w) => total + toCents(w), 0n));
}

/** BR-04: kg nhân đơn giá, nửa đồng làm tròn lên (giống `line_amount` ở backend). */
export function lineAmount(weightKg: string, unitPrice: number): number {
  return Number((toCents(weightKg) * BigInt(unitPrice) + 50n) / 100n);
}

/** Đơn giá bán là số đồng nguyên: «50000» hoặc «50.000». Còn lại trả `null`, không đoán. */
export function parsePrice(raw: string): number | null {
  const text = raw.trim();
  if (!/^(\d+|\d{1,3}(\.\d{3})+)$/.test(text)) return null;
  const value = Number(text.replaceAll(".", ""));
  return value <= MAX_PRICE ? value : null;
}

/** Cân bán trên cân mua, %, một chữ số thập phân, làm tròn nửa lên: «94,4». */
export function sellRatio(soldKg: string, boughtKg: string): string | null {
  const bought = toCents(boughtKg);
  if (bought <= 0n) return null;
  const tenths = (toCents(soldKg) * 2000n + bought) / (bought * 2n);
  return `${tenths / 10n},${tenths % 10n}`;
}

/** Dòng phụ chỉ OWNER thấy (TK 6.3). */
export function ratioText(soldKg: string, lots: readonly Lot[]): string | null {
  const bought = sumKg(lots.map((lot) => lot.weight_kg));
  const ratio = sellRatio(soldKg, bought);
  if (ratio === null) return null;
  return `Cân lúc mua ${formatKg(bought)} kg → cân lúc bán ${formatKg(soldKg)} kg (${ratio}%)`;
}

// ----------------------------------------------------------------------------- quét

const LOT_STATUS_PROBLEM: Record<string, string> = {
  SOLD: "đã bán",
  RESERVED: "đang giữ cho lệnh sản xuất",
  USED: "đã dùng cho sản xuất",
  CANCELLED: "đã huỷ",
};

export type SaleLine = {
  material_id: number;
  material_name: string;
  grade_id: number;
  grade_name: string;
  weight_kg: string;
  unit_price: number;
  lots: Lot[];
};

export function isLotCode(code: string): boolean {
  return /^[A-Z0-9-]{1,32}$/.test(code);
}

export function unknownLotMessage(code: string): string {
  return `Không có lô mã ${code}`;
}

/** BR-07: mỗi lô một lần trong phiếu, kể cả ở dòng đang soạn. */
export function duplicateProblem(
  code: string,
  lines: readonly SaleLine[],
  draftLots: readonly Lot[],
): string | null {
  const index = lines.findIndex((line) => line.lots.some((lot) => lot.code === code));
  if (index >= 0) return `Lô ${code} đã quét trong phiếu này (dòng ${index + 1})`;
  if (draftLots.some((lot) => lot.code === code)) return `Lô ${code} đã quét trong phiếu này`;
  return null;
}

/** Lô vừa tra được có đưa vào dòng đang soạn được không. Khác hạng vẫn được (TK 6.3). */
export function lotProblem(lot: Lot, material: MaterialChoice): string | null {
  if (lot.status !== "IN_STOCK") {
    return `Lô ${lot.code} ${LOT_STATUS_PROBLEM[lot.status] ?? "không còn trong kho"}`;
  }
  if (lot.material_id !== material.id) {
    return `Lô ${lot.code} là ${lot.material_name}, dòng đang chọn ${material.name}`;
  }
  return null;
}

/** Lô còn chọn được trong danh sách: bỏ lô đã nằm ở dòng đã thêm. Giữ thứ tự cũ nhất trước của API. */
export function availableLots(stock: readonly Lot[], lines: readonly SaleLine[]): Lot[] {
  const used = new Set(lines.flatMap((line) => line.lots.map((lot) => lot.code)));
  return stock.filter((lot) => !used.has(lot.code));
}

// ----------------------------------------------------------------------------- dòng và phiếu

export type Draft = {
  material: MaterialChoice | null;
  grade: GradeChoice | null;
  lots: Lot[];
  weight: string;
  price: string;
};

export type LineResult =
  | { ok: true; line: SaleLine }
  | { ok: false; field: "material" | "scan" | "weight" | "price"; message: string };

export function buildLine(draft: Draft): LineResult {
  const { material, grade, lots } = draft;
  if (!material || !grade) {
    return { ok: false, field: "material", message: "Chọn nguyên liệu và loại bán trước" };
  }
  if (lots.length === 0) {
    return { ok: false, field: "scan", message: "Quét hoặc chọn lô đem xuất" };
  }
  const weight = parseWeight(draft.weight);
  if (weight === null) {
    return {
      ok: false,
      field: "weight",
      message: "Gõ số cân lúc bán: số lớn hơn 0, tối đa 2 số lẻ, từ 1000 gõ liền (1180)",
    };
  }
  const price = parsePrice(draft.price);
  if (price === null) {
    return { ok: false, field: "price", message: "Gõ đơn giá bán (số đồng nguyên)" };
  }
  return {
    ok: true,
    line: {
      material_id: material.id,
      material_name: material.name,
      grade_id: grade.id,
      grade_name: grade.name,
      weight_kg: weight,
      unit_price: price,
      lots: [...lots],
    },
  };
}

export function totals(lines: readonly SaleLine[]): { kg: string; amount: number } {
  return {
    kg: sumKg(lines.map((line) => line.weight_kg)),
    amount: lines.reduce((sum, line) => sum + lineAmount(line.weight_kg, line.unit_price), 0),
  };
}

export type SaveResult = { ok: true; body: IssueBody } | { ok: false; message: string };

export function buildIssueBody(
  buyer: Buyer | null,
  channel: Channel,
  lines: readonly SaleLine[],
  draft: Draft,
): SaveResult {
  if (!buyer) return { ok: false, message: "Chọn người mua trước khi lưu" };
  // Không lặng lẽ bỏ lô đã quét mà chưa thành dòng.
  if (draft.lots.length > 0 || draft.weight.trim() !== "") {
    return {
      ok: false,
      message: "Dòng đang soạn chưa vào phiếu: bấm «+ Thêm dòng», hoặc bỏ chọn lô và xoá số cân",
    };
  }
  if (lines.length === 0) return { ok: false, message: "Phiếu chưa có dòng hàng nào" };
  return {
    ok: true,
    body: {
      kind: "DRY_CINNAMON",
      customer_id: buyer.id,
      channel,
      lines: lines.map((line) => ({
        material_id: line.material_id,
        grade_id: line.grade_id,
        weight_kg: line.weight_kg,
        unit_price: line.unit_price,
        lot_codes: line.lots.map((lot) => lot.code),
      })),
    },
  };
}

export function printPath(issueId: number): string {
  return `/quan-ly/phieu-xuat/${issueId}/in`;
}
