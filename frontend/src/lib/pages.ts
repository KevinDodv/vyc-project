// Trang tĩnh ở /<slug> (TK 8.1, nội dung từ site_page) và link tới chúng ở Header, Footer.
import { POLICY_LINKS } from "./business";

/** Khớp kiểu `Slug` của API (backend/catalog/api/schemas/products.py): chuỗi khác dạng này không thể là trang. */
const PAGE_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const PAGE_SLUG_MAX = 120;

/** false thì trả 404 ngay, không gọi API: "..", ký tự NUL, "wp-login.php"... */
export function isPageSlug(slug: string): boolean {
  return slug.length <= PAGE_SLUG_MAX && PAGE_SLUG.test(slug);
}

export const HEADER_LINKS = [
  { href: "/", label: "Trang chủ" },
  { href: "/cau-chuyen", label: "Câu chuyện" },
  { href: "/san-pham", label: "Sản phẩm" },
  { href: "/truy-xuat", label: "Truy xuất nguồn gốc" },
  { href: "/lien-he", label: "Liên hệ" },
] as const;

const CONTACT_PATH = "/lien-he";

export const FOOTER_ABOUT_LINKS = [
  { href: "/cau-chuyen", label: "Câu chuyện" },
  { href: "/vung-que-van-yen", label: "Vùng quế Văn Yên" },
  ...POLICY_LINKS.filter((l) => l.href === CONTACT_PATH),
];

export const FOOTER_POLICY_LINKS = POLICY_LINKS.filter((l) => l.href !== CONTACT_PATH);
