/** Menu «Danh mục» của app quản lý và nhãn người dùng trên thanh trên (TK mục 2, 5; frontend-seo.md 1.1, 5.5).
 *  Chỉ là lớp ẩn mục cho gọn: quyền thật kiểm ở middleware và API. */

export type AdminRole = "OWNER" | "WORKSHOP";

export type MenuItem = {
  href: string;
  label: string;
  /** true: ẩn với WORKSHOP. false: WORKSHOP vẫn vào xem (TK mục 2: danh mục «chỉ xem», công thức và phụ liệu không thấy giá). */
  ownerOnly: boolean;
};

export const ROLE_LABEL: Record<AdminRole, string> = {
  OWNER: "Chủ doanh nghiệp",
  WORKSHOP: "Xưởng",
};

/** Thứ tự theo mockup (31-admin.html), route theo brief task #86 (dưới /quan-ly, không có /danh-muc). */
export const CATALOG_MENU: readonly MenuItem[] = [
  { href: "/quan-ly/nguoi-ban", label: "Người bán & đồi quế", ownerOnly: false },
  { href: "/quan-ly/san-pham", label: "Sản phẩm", ownerOnly: true },
  { href: "/quan-ly/nguyen-lieu", label: "Nguyên liệu & hạng", ownerOnly: false },
  { href: "/quan-ly/cong-thuc", label: "Công thức", ownerOnly: false },
  { href: "/quan-ly/phu-lieu", label: "Phụ liệu", ownerOnly: false },
  { href: "/quan-ly/dia-ban", label: "Địa bàn", ownerOnly: false },
  { href: "/quan-ly/khach-hang", label: "Khách & kênh bán", ownerOnly: true },
  { href: "/quan-ly/loai-hang", label: "Loại hàng hóa", ownerOnly: false },
  { href: "/quan-ly/bang-gia", label: "Bảng giá", ownerOnly: true },
  { href: "/quan-ly/chung-nhan", label: "Chứng nhận", ownerOnly: true },
  // WORKSHOP xem được (API cho cả hai vai đọc), màn tự ẩn nút «Thêm» và «Lưu».
  { href: "/quan-ly/trang-tinh", label: "Trang tĩnh", ownerOnly: false },
  { href: "/quan-ly/tai-khoan", label: "Tài khoản", ownerOnly: true },
  { href: "/quan-ly/cai-dat", label: "Cài đặt", ownerOnly: true },
];

/** Màn nhập, xuất, tồn kho của GĐ1 (TK mục 6): cả hai vai vào được, giá do API lọc theo vai. */
export const OPS_MENU: readonly MenuItem[] = [
  { href: "/quan-ly/nhap-hang", label: "Nhập hàng", ownerOnly: false },
  { href: "/quan-ly/phieu-nhap", label: "Phiếu nhập", ownerOnly: false },
  { href: "/quan-ly/xuat-hang", label: "Xuất hàng", ownerOnly: false },
  { href: "/quan-ly/phieu-xuat", label: "Phiếu xuất", ownerOnly: false },
  { href: "/quan-ly/ton-kho", label: "Xem tồn kho", ownerOnly: false },
  { href: "/quan-ly/kiem-ke", label: "Kiểm kê", ownerOnly: false },
];

export type HomeTile = { href: string; label: string; icon: string };

/** Nút lớn trên trang chủ xưởng. GĐ1 chỉ ba nút (lộ trình, mockup A-04): nút GĐ2 chưa hiện. */
export const WORKSHOP_TILES: readonly HomeTile[] = [
  { href: "/quan-ly/nhap-hang", label: "Nhập hàng", icon: "⚖️" },
  { href: "/quan-ly/xuat-hang", label: "Xuất hàng", icon: "🚚" },
  { href: "/quan-ly/ton-kho", label: "Xem tồn kho", icon: "📦" },
];

/** Nút nhỏ dưới ba nút lớn, theo mockup trang chủ xưởng đã duyệt. */
export const WORKSHOP_LINKS: readonly HomeTile[] = [
  { href: "/quan-ly/phieu-nhap", label: "Phiếu nhập hôm nay", icon: "🧾" },
  { href: "/quan-ly/phieu-xuat", label: "Phiếu xuất", icon: "📋" },
];

export function visibleMenu(role: AdminRole | undefined): MenuItem[] {
  if (!role) return [];
  return CATALOG_MENU.filter((item) => role === "OWNER" || !item.ownerOnly);
}

/** Mục đang mở: đúng đường dẫn hoặc trang con của nó (`/quan-ly/loai-hang/3`), không nhầm tiền tố chung chữ. */
export function isActivePath(href: string, pathname: string): boolean {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  return path === href || path.startsWith(`${href}/`);
}

export function isCatalogPath(pathname: string): boolean {
  return CATALOG_MENU.some((item) => isActivePath(item.href, pathname));
}

function sameText(a: string, b: string): boolean {
  return a.trim().toLocaleLowerCase("vi") === b.trim().toLocaleLowerCase("vi");
}

/** Tên và huy hiệu vai trên thanh trên. Tài khoản chủ tạo bằng `create_owner` có họ tên mặc định
 *  «Chủ doanh nghiệp» trùng nhãn vai; hiện cả hai thì chữ lặp hai lần (#915), nên khi trùng chỉ hiện một. */
export function userLabel(user: { full_name: string; role: AdminRole }): {
  name: string;
  roleBadge: string | null;
} {
  const roleLabel = ROLE_LABEL[user.role];
  const name = user.full_name.trim();
  if (!name) return { name: roleLabel, roleBadge: null };
  return { name, roleBadge: sameText(name, roleLabel) ? null : roleLabel };
}
