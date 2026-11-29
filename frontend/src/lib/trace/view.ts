// Chọn trường hợp hiển thị của /q/<serial> theo bảng TK 8.4.
import type { ImageRef } from "../image";
import type { TraceDto, TraceFarmer, TraceScan } from "./types";

export const MESSAGES = {
  CLOSED: "Chức năng truy xuất chưa mở",
  NOT_FOUND: "Mã không có trong hệ thống — sản phẩm có thể không chính hãng",
  UNASSIGNED: "Mã chưa được kích hoạt — sản phẩm có thể không chính hãng",
  VOID: "Mã đã bị hủy",
  RECALLED: "Lô sản phẩm này đã được thu hồi, vui lòng liên hệ để đổi",
} as const;

export const MAX_HILL_PHOTOS = 3;

type Recalled = Extract<TraceDto, { status: "RECALLED" }>;
type Genuine = Extract<TraceDto, { status: "IN_STOCK" | "ISSUED" }>;

export type TraceView =
  /** Chỉ một câu thông báo và số liên hệ. */
  | { kind: "message"; result: "NOT_FOUND" | "UNASSIGNED" | "VOID"; message: string }
  /** Khung đỏ và thông tin sản phẩm. */
  | {
      kind: "recalled";
      result: "RECALLED";
      message: string;
      data: Recalled;
      warning: string | null;
    }
  /** Nội dung truy xuất đầy đủ. */
  | {
      kind: "genuine";
      result: Genuine["status"];
      data: Genuine;
      warning: string | null;
      /** Chỉ hộ đã đồng ý công khai, không trùng tên. */
      farmerNames: string[];
      /** null: ẩn khối «Vùng nguyên liệu». */
      area: {
        places: string[];
        former_name: string;
        years: string | null;
        photos: ImageRef[];
      } | null;
    };

const vnDate = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Ho_Chi_Minh",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

/** "YYYY-MM-DD" giữ nguyên ngày; thời điểm ISO UTC quy về giờ Việt Nam. Ra dd/mm/yyyy. */
export function formatDate(value: string): string {
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  return day ? `${day[3]}/${day[2]}/${day[1]}` : vnDate.format(new Date(value));
}

/** Dòng vàng khi số lần quét VƯỢT ngưỡng (bằng ngưỡng thì chưa). */
export function scanWarning(scan: TraceScan): string | null {
  if (scan.count <= scan.warning_threshold) return null;
  const first = scan.first_scanned_at ? `, lần đầu ngày ${formatDate(scan.first_scanned_at)}` : "";
  return `Mã này đã được quét ${scan.count} lần${first}. Nếu bạn vừa mua mới, hãy liên hệ chúng tôi.`;
}

export function consentedFarmers(farmers: TraceFarmer[]): string[] {
  return [...new Set(farmers.filter((f) => f.public_consent === true).map((f) => f.name))];
}

function yearRange(from: number | null, to: number | null): string | null {
  const years = [from, to].filter((y) => y !== null);
  return years.length > 0 ? [...new Set(years)].join("–") : null;
}

/** `trace` null: mã không có trong hệ thống. */
export function chooseView(trace: TraceDto | null): TraceView {
  if (!trace) return { kind: "message", result: "NOT_FOUND", message: MESSAGES.NOT_FOUND };
  switch (trace.status) {
    case "UNASSIGNED":
    case "VOID":
      return { kind: "message", result: trace.status, message: MESSAGES[trace.status] };
    case "RECALLED":
      return {
        kind: "recalled",
        result: "RECALLED",
        message: MESSAGES.RECALLED,
        data: trace,
        warning: scanWarning(trace.scan),
      };
    case "IN_STOCK":
    case "ISSUED": {
      const area = trace.material_area;
      return {
        kind: "genuine",
        result: trace.status,
        data: trace,
        warning: scanWarning(trace.scan),
        farmerNames: consentedFarmers(trace.farmers),
        area: area
          ? {
              places: [...new Set(area.places)],
              former_name: area.former_name,
              years: yearRange(area.planting_year_from, area.planting_year_to),
              photos: area.photos.slice(0, MAX_HILL_PHOTOS),
            }
          : null,
      };
    }
    default:
      // Trạng thái lạ từ API: không bao giờ coi là chính hãng.
      return { kind: "message", result: "NOT_FOUND", message: MESSAGES.NOT_FOUND };
  }
}
