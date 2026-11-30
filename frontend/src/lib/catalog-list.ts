// Trang danh sách /san-pham (TK 8.1): đọc tham số URL, tính trang và đường dẫn canonical. Hàm thuần.
import type { PublicProductOut } from "./seo";

export const LIST_PATH = "/san-pham";
export const PAGE_SIZE = 24;
/** Khớp MAX_OFFSET ở backend/website/services.py. */
export const MAX_OFFSET = 10_000;
export const MAX_PAGE = Math.floor(MAX_OFFSET / PAGE_SIZE) + 1;
export const OTHER_LIMIT = 3;

/** Nút lọc. API công khai chưa trả loại hàng, nên chép các loại nhóm PRODUCT đã seed
 *  (backend/catalog/migrations/0002_seed_goods_type.py). Loại thêm sau vẫn lọc được bằng ?loai=<mã>. */
export const GOODS_TYPES = [
  { code: "TINH_DAU", name: "Tinh dầu" },
  { code: "TUI_THOM", name: "Túi thơm" },
  { code: "TRA", name: "Trà" },
  { code: "BOT", name: "Bột" },
  { code: "ONG_QUE", name: "Ống quế" },
  { code: "QUE_KHO_XK", name: "Quế khô XK" },
] as const;

/** Khớp kiểu `Code` của loại hàng (backend/catalog/api/goods_types.py). */
const GOODS_TYPE_CODE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/;
const PAGE_NUMBER = /^[1-9]\d*$/;

export interface ListParams {
  goodsType: string | null;
  page: number;
}

/** Chỉ đọc `loai` và `trang`. Giá trị sai dạng và tham số khác bị bỏ. */
export function parseListParams(query: URLSearchParams): ListParams {
  const type = query.get("loai") ?? "";
  const page = query.get("trang") ?? "";
  return {
    goodsType: GOODS_TYPE_CODE.test(type) ? type : null,
    page: PAGE_NUMBER.test(page) ? Number(page) : 1,
  };
}

/** Query chuẩn của một trang danh sách: "" hoặc "?loai=…&trang=…". Trang 1 không có `trang`. */
export function listSearch({ goodsType, page }: ListParams): string {
  const query = new URLSearchParams();
  if (goodsType) query.set("loai", goodsType);
  if (page > 1) query.set("trang", String(page));
  const text = query.toString();
  return text ? `?${text}` : "";
}

export function listHref(params: ListParams): string {
  return `${LIST_PATH}${listSearch(params)}`;
}

/** Query gửi API; xin dư một sản phẩm để biết còn trang sau. null: vượt trần offset, trang 404. */
export function listQuery({ goodsType, page }: ListParams) {
  if (page > MAX_PAGE) return null;
  return {
    goods_type: goodsType ?? undefined,
    limit: PAGE_SIZE + 1,
    offset: (page - 1) * PAGE_SIZE,
  };
}

/** Cắt kết quả của `listQuery`. null: trang vượt số lượng (404). Trang 1 rỗng vẫn hợp lệ.
 *  API không trả tổng số, nên `total` chỉ có khi cả danh sách vừa một trang (E8). */
export function slicePage(rows: PublicProductOut[], page: number) {
  if (page > 1 && rows.length === 0) return null;
  return {
    products: rows.slice(0, PAGE_SIZE),
    prev: page > 1 ? page - 1 : null,
    next: rows.length > PAGE_SIZE && page < MAX_PAGE ? page + 1 : null,
    total: page === 1 && rows.length <= PAGE_SIZE ? rows.length : null,
  };
}

export function listHeading(goodsType: string | null): string {
  return GOODS_TYPES.find((t) => t.code === goodsType)?.name ?? "Sản phẩm";
}

/** h1 của trang danh sách. Thẻ <title> và mô tả meta vẫn dùng `listHeading`. */
export function listTitle(goodsType: string | null): string {
  return goodsType ? listHeading(goodsType) : "Tất cả sản phẩm từ quế Văn Yên";
}

/** Khối «sản phẩm khác» của trang chi tiết (TK 8.2): bỏ sản phẩm đang xem.
 *  Gọi API với limit `OTHER_LIMIT + 1`; kết quả rỗng thì trang ẩn khối. */
export function otherProducts(
  rows: PublicProductOut[],
  currentSlug: string,
  limit = OTHER_LIMIT,
): PublicProductOut[] {
  return rows.filter((p) => p.slug !== currentSlug).slice(0, limit);
}
