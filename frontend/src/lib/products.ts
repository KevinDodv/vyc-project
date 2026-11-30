import type { PublicProductOut } from "./seo";

/** Số thẻ sản phẩm tối đa ở dải «Sản phẩm tiêu biểu» của trang chủ (E13). */
export const HOME_LIMIT = 8;

/** Trang chủ (frontend-seo.md 5.3): giữ nguyên thứ tự API trả cho nhóm nổi bật (không tự sắp),
 *  rồi nối các sản phẩm mới cập nhật chưa có trong nhóm đó (so theo slug), cắt còn `limit`. */
export function mergeFeatured(
  featured: PublicProductOut[],
  recent: PublicProductOut[],
  limit = HOME_LIMIT,
): PublicProductOut[] {
  const seen = new Set<string>();
  const out: PublicProductOut[] = [];
  for (const p of [...featured, ...recent]) {
    if (seen.has(p.slug)) continue;
    seen.add(p.slug);
    out.push(p);
    if (out.length === limit) break;
  }
  return out;
}

/** Thẻ tĩnh «Sắp ra mắt» ở trang chủ (E1). `goodsType` là mã loại hàng đã seed
 *  (backend/catalog/migrations/0002_seed_goods_type.py). */
export const COMING_SOON = [
  { goodsType: "TRA", typeName: "Trà", name: "Trà quế" },
  { goodsType: "BOT", typeName: "Bột", name: "Bột quế" },
] as const;

export type ComingSoonItem = (typeof COMING_SOON)[number];

/** Thẻ nào còn hiện: loại hàng của nó chưa có sản phẩm đăng nào. `hasPublished` trả null khi không
 *  hỏi được API: ẩn thẻ (không hứa «Sắp ra mắt» khi chưa chắc) và báo `failed` để trang không cache. */
export async function findComingSoon(
  hasPublished: (goodsType: string) => Promise<boolean | null>,
): Promise<{ items: ComingSoonItem[]; failed: boolean }> {
  const states = await Promise.all(COMING_SOON.map((item) => hasPublished(item.goodsType)));
  return {
    items: COMING_SOON.filter((_, i) => states[i] === false),
    failed: states.includes(null),
  };
}
