// DTO công khai của trang truy xuất /q/<serial> (TK 8.4, BR-17). Viết tay vì GĐ2 chưa có
// GET /api/public/trace/{code}; khi có API thì thay bằng kiểu sinh từ openapi/public.json.
//
// CHỈ có trường TK 8.4 cho phép. KHÔNG thêm: giá, giá vốn, hiệu suất, thương lái, khách hàng,
// mã phiếu, SĐT hộ dân, nơi bán phụ liệu, mã lô phụ liệu, mã lô dầu quế, mã lô nguyên liệu.
import type { ImageRef } from "../image";

export interface TraceProduct {
  /** Chỉ dùng cho sự kiện trace_scan (TK 8.3). */
  sku: string;
  name: string;
  /** Trang sản phẩm cho nút «Mua lại»; null khi sản phẩm không còn công khai. */
  slug: string | null;
  /** widths rỗng: ảnh đơn ở `url`, không có biến thể AVIF/WebP (chỉ dữ liệu mẫu). */
  image: ImageRef | null;
  /** Câu chuyện sản phẩm dạng chữ thuần, không phải HTML. */
  story_excerpt: string | null;
}

export interface TraceLot {
  /** Mã lô thành phẩm. */
  code: string;
  /** YYYY-MM-DD */
  mfg_date: string;
  /** YYYY-MM-DD */
  exp_date: string;
}

/** Chỉ tính từ các lô quế ở cuối chuỗi truy xuất. */
export interface TraceMaterialArea {
  /** Xã / thôn của các đồi trong lô. */
  places: string[];
  /** Địa danh cũ, ví dụ "Văn Yên, Yên Bái". */
  former_name: string;
  planting_year_from: number | null;
  planting_year_to: number | null;
  /** Ảnh đồi; trang hiện tối đa 3. */
  photos: ImageRef[];
}

/** API công khai chỉ được gửi hộ đã đồng ý; trang vẫn lọc theo cờ này (BR-17). */
export interface TraceFarmer {
  name: string;
  public_consent: boolean;
}

/** Chỉ chứng nhận còn hiệu lực (API lọc). */
export interface TraceCertificate {
  name: string;
  number: string;
  issuer: string | null;
  /** YYYY-MM-DD */
  expires_on: string | null;
}

export interface TraceScan {
  count: number;
  /** ISO UTC */
  first_scanned_at: string | null;
  /** setting.scan_warning_threshold (BR-18) */
  warning_threshold: number;
}

/** Mã không tồn tại không có DTO: xem TraceOutcome ở source.ts. */
export type TraceDto =
  | { status: "UNASSIGNED" }
  | { status: "VOID" }
  | { status: "RECALLED"; product: TraceProduct; lot: TraceLot; scan: TraceScan }
  | {
      status: "IN_STOCK" | "ISSUED";
      product: TraceProduct;
      lot: TraceLot;
      /** null: lô không có lô quế nào (nhánh dầu quế mua ngoài), ẩn khối «Vùng nguyên liệu». */
      material_area: TraceMaterialArea | null;
      farmers: TraceFarmer[];
      certificates: TraceCertificate[];
      scan: TraceScan;
    };
