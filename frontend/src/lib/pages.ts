// Trang tĩnh ở /<slug> (TK 8.1, nội dung từ site_page) và link chính sách ở Footer.
import { POLICY_LINKS } from "./business";

/** Khớp kiểu `Slug` của API (backend/catalog/api/schemas/products.py): chuỗi khác dạng này không thể là trang. */
const PAGE_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const PAGE_SLUG_MAX = 120;

/** false thì trả 404 ngay, không gọi API: "..", ký tự NUL, "wp-login.php"... */
export function isPageSlug(slug: string): boolean {
  return slug.length <= PAGE_SLUG_MAX && PAGE_SLUG.test(slug);
}

/** /lien-he nằm trong POLICY_LINKS nhưng Footer đặt link này ở cột «Liên hệ». */
export const FOOTER_POLICY_LINKS = POLICY_LINKS.filter((l) => l.href !== "/lien-he");
