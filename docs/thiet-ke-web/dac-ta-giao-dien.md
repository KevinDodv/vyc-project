# Đặc tả giao diện website công khai

Task #220. Chuẩn phần nhìn là bộ HTML của sếp (#2546), chép nguyên ở [`html/`](html/).

Quy ước dẫn nguồn: `css:12` là `html/assets/css/styles.css` dòng 12. `idx`, `ds`, `ct`, `tx` là `html/index.html`, `san-pham.html`, `chi-tiet-san-pham.html`, `truy-xuat.html`.

- Đường dẫn component viết tắt từ `frontend/src/`. «Mới» là file chưa có.
- `trang-chu.md` (cùng thư mục) giữ để đối chiếu chữ. Phần nhìn theo bộ HTML.
- Chỗ nào bộ HTML mâu thuẫn với hệ thống thì xem mục (e). E1–E13 đã chốt, dev làm theo cột «Chốt».

## 0. Bộ gốc

| File | Dung lượng (byte) |
| --- | --- |
| `assets/css/styles.css` | 20 532 |
| `index.html` | 19 321 |
| `san-pham.html` | 12 945 |
| `chi-tiet-san-pham.html` | 10 523 |
| `truy-xuat.html` | 5 589 |

- Đủ 5 file, `diff -r` với thư mục gốc không khác. Không file nào quá 5 MB.
- File gốc dùng CRLF. `.gitattributes` đổi sang LF khi commit, nội dung không đổi.
- Bộ **không có ảnh, font, logo**. Ảnh đều là khung giữ chỗ `.ph`. Font tải từ Google Fonts (`idx:13-15`). Các đường dẫn `assets/img/...` trong thẻ meta không có file.
- Ảnh chụp bản gốc: `.proteam/evidence/thiet-ke-goc-{trang-chu,san-pham,chi-tiet,truy-xuat}-{may-tinh,dien-thoai}.png` (1440 và 390 px).

## Luật chung khi chuyển sang Astro

1. **Không dùng thuộc tính `style="…"` và `<script>` nhúng.** CSP ở `deploy/caddy/Caddyfile:14` chặn cả hai. Mọi `style=` trong HTML chuyển thành class. JS viết trong `<script>` của Astro để thành file ngoài (`assetsInlineLimit: 0` đã bật).
2. **Không gọi Google Fonts.** Font tự host (`docs/kien-truc/frontend-seo.md` mục 4.2).
3. Chỉ có **giao diện sáng** (bộ HTML không có bản tối). Giữ `color-scheme: light`.
4. Không đổi giao diện `/quan-ly`: mọi thay đổi nằm ở `styles/site.css`, admin dùng file CSS riêng.
5. Chữ giữ chỗ trong HTML (`[GIÁ]`, `[SĐT]`, `[TÊN DOANH NGHIỆP]`…) **không đưa lên web**. Lấy từ API hoặc `lib/business.ts`; link chưa có giá trị thật thì ẩn như code hiện tại.

## (a) Token

Khai trong `styles/site.css`: màu trùng vai daisyUI đặt ở `@plugin "daisyui/theme"`, còn lại đặt ở `@theme`.

### Màu

| Gốc | Hex | Dòng | Vai trò | Biến đề xuất |
| --- | --- | --- | --- | --- |
| `--paper` | `#f7f1e8` | css:16 | Nền trang; chữ trên nút tối | `--color-base-100`, `--color-neutral-content` |
| `--paper-2` | `#efe5d6` | css:17 | Khối phụ, nền ảnh chờ, hover nút viền | `--color-base-200` |
| `--line` | `#e2d5c2` | css:23 | Đường kẻ, viền thẻ | `--color-base-300` |
| `--ink` | `#2a2019` | css:21 | Chữ chính | `--color-base-content` |
| `--muted` | `#6b5a4c` | css:22 | Chữ phụ | `--color-muted` |
| `--cinnamon` | `#9a4e2c` | css:14 | Nút chính, liên kết | `--color-primary` (content `#ffffff`, css:68) |
| `--cinnamon-d` | `#7a3b1f` | css:15 | Hover, chữ huy hiệu | `--color-secondary` (content `#ffffff`) |
| `--gold` | `#b8925a` | css:18 | Đường kẻ nhấn, viền nút phụ, số bước | `--color-accent` (content `#2b1a12`) |
| `--gold-l` | `#d9bf8c` | css:19 | Chữ nhỏ, chữ nghiêng trên nền tối | `--color-gold-light` |
| `--bark` | `#2b1a12` | css:12 | Hero, dải tối, chân trang | `--color-neutral` |
| `--bark-2` | `#3d2619` | css:13 | Ô nhập, ảnh chờ trên nền tối | `--color-bark-2` |
| thẻ | `#fffaf3` | css:128 | Nền thẻ, hộp, viên lọc | `--color-surface` |
| chữ dẫn hero | `#e9dccb` | css:102, 183 | Chữ dẫn, link chân trang | `--color-on-dark` |
| chữ phụ tối | `#d8c9b6` | css:124, 149, 179 | Chữ đoạn trên nền tối | `--color-on-dark-muted` |
| chữ mờ tối | `#a8927d` | css:176, 187 | Placeholder, dòng bản quyền | `--color-on-dark-faint` |
| tagline tối | `#b9a58f` | css:186 | Dòng phụ logo ở chân trang | gộp vào `--color-on-dark-faint` |
| viền tối | `#4e3324` | css:83, 179, 187 | Đường kẻ chân trang | `--color-bark-line` |
| viền ô nhập tối | `#5a3d2c` | css:146, 174 | Đường nối bước (viền ô nhập: xem «Sửa về tiếp cận») | `--color-bark-line-2` |
| `--leaf` | `#3e5b3d` | css:20, 232 | Chỉ cho «chính hãng» | `--color-success` (content `#ffffff`) |
| chữ phụ trên xanh | `#dfe9dc` | css:235 | Dòng phụ khối chính hãng | `--color-success-soft` |
| cảnh báo | `#fff4df` / `#e2b866` / `#5a3d0d` | css:236 | Nền / viền / chữ | `--color-warn-bg`, `--color-warn-line`, `--color-warn-ink` |
| thu hồi | `#fde8e4` / `#d9826f` / `#6b1f12` | tx:34 | Nền / viền / chữ | `--color-recall-bg`, `--color-recall-line`, `--color-recall-ink` |

`--color-error` (`#b3261e`) và `--color-info` giữ nguyên: bộ HTML không có.

### Font

`--f-display` (css:26) → `--font-display: "Playfair Display", Georgia, "Times New Roman", serif`.
`--f-body` (css:27) → `--font-sans` (đang có), giữ font dự phòng chỉnh theo Arial.

| Cấp | Họ, đậm | Cỡ | Dãn dòng | Dòng | Class đề xuất |
| --- | --- | --- | --- | --- | --- |
| h1 hero (chữ nhấn *nghiêng* `gold-l`) | display 500 | `clamp(38px, 5.2vw, 64px)` | 1.12 | css:28, 100-101 | `text-hero` |
| h1 chi tiết | display 500 | `clamp(34px, 4vw, 48px)` | 1.12 | css:201 | `text-title` |
| h1 trang, h2 khối | display 500 | `clamp(30px, 3.4vw, 44px)` | 1.12 | css:29, 122, 309 | `text-h2` |
| h1 trên `/q` | display 500 | 24px | 1.12 | css:239 | `text-2xl` |
| h3 thẻ, h2 «Nguồn gốc» | display 500 | 22px | 1.12 | css:30, 133, 216 | `text-h3` |
| h3 bước, h2 trên `/q` | display 500 | 20px | 1.12 | css:148, 241 | `text-xl` |
| Tiêu đề mục gập | display 500 | 19px | 1.2 | css:222 | `text-[1.1875rem]` |
| Tên thương hiệu | display 600 | 22px (điện thoại 20) | 1 | css:90, 266 | |
| «Sản phẩm chính hãng» | display 600 | 20px | 1.2 | css:234 | |
| Số bước 01–04 | display 400 trong CSS, bộ chỉ tải 500 | 52px, `gold` | 1 | css:145 | dùng 500 |
| Chữ thân | sans 400 | 17px | 1.65 | css:31, 44 | đặt ở `body`, **không** đổi cỡ gốc `html` |
| Chữ dẫn hero | sans 400 | 18px | 1.65 | css:102 | `text-lg` |
| Giá | sans 500 | 18px thẻ, 28px chi tiết | 1 | css:139, 203 | |
| Nút | sans 500 | 16px | 1 | css:65 | |
| Menu, mô tả thẻ, chân trang | sans 400 | 15px | 1.65 | css:93, 137, 179 | `text-[0.9375rem]` |
| Nhãn nhỏ, đường dẫn | sans 400 | 14px | 1.65 | css:32, 57, 190 | `text-sm` |
| Tiêu đề cột chân trang | sans 600 | 14px, `gold-l` | 1.2 | css:181 | |
| Huy hiệu, ghi chú, dòng phụ logo | sans 400 | 12–13px | | css:91, 140, 158 | `text-xs` / `text-[0.8125rem]` |

Tiêu đề dùng `text-wrap: balance` (css:50).

Bộ HTML tải Be Vietnam Pro 400, 500, 600 và Playfair Display 500, 600, 500 nghiêng (`idx:15`). Web chỉ tải BVP 400, 600 và Playfair 500, 500 nghiêng (E5); số byte ở frontend-seo.md 4.2.

### Khoảng cách và bố cục

| Gốc | Giá trị | Dòng | Biến / class đề xuất |
| --- | --- | --- | --- |
| Khung trang `--max` | 1200px gồm cả lề | css:35, 53 | `--container-page: 75rem` → `max-w-page mx-auto` |
| Lề ngang `--pad` | `max(5vw, 20px)` | css:36 | `--spacing-gutter` → `px-gutter` |
| Đệm dọc khối | `clamp(64px, 9vw, 112px)` | css:118 | `--spacing-section` → `py-section` |
| Đầu khối → nội dung | 48px, gap 24px | css:121 | `mb-12 gap-6` |
| Hero | đệm 88/96px (điện thoại 56/72), gap 56px (40) | css:99, 255 | |
| Lưới thẻ | `auto-fill, minmax(260px, 1fr)`, gap 28px | css:127 | `gap-7` |
| Thân thẻ | 22px 22px 24px, gap 8px | css:131 | `p-[1.375rem] pb-6 gap-2` |
| Hai cột (vùng quế) | gap 64px | css:152 | `gap-16` |
| Chi tiết sản phẩm | cột 1.1 / 1, gap 64px, đáy 80px | css:194 | |
| Hộp truy xuất | tối đa 520px, đệm 20/20/40 | css:230 | `max-w-[32.5rem]` |
| Đầu trang | cao tối thiểu 76px | css:87 | `min-h-19` |
| Neo cuộn | `scroll-padding-top: 88px` | css:41 | đặt ở `html` (đầu trang dính) |

### Bo góc, bóng, chuyển động

| Chỗ | Giá trị | Dòng | Biến đề xuất |
| --- | --- | --- | --- |
| Nút, ô nhập (`--radius`) | 4px | css:37, 64, 174 | `--radius-field: 0.25rem` |
| Thẻ, hộp, ảnh | 0 | css:128, 161, 215 | `--radius-box: 0` |
| Huy hiệu, viên xã, nút lọc | 99px | css:140, 157, 313 | `--radius-selector: 9999px` |
| Viên chọn quy cách | 0 | css:209 | |
| Nút dải trượt | tròn 52px (điện thoại 44) | css:293, 327 | |
| Thẻ khi hover | `translateY(-4px)`, `0 18px 36px -18px rgb(43 26 18 / .35)`, .25s | css:128-129 | `--shadow-card-hover` |
| Nút dải trượt | `0 10px 24px -12px rgb(43 26 18 / .45)` | css:296 | `--shadow-float` |
| Bó ống quế | `drop-shadow(0 18px 24px rgb(0 0 0 / .35))` | css:106 | `--drop-shadow-quills` |
| Đầu trang | nền `paper` 94%, mờ 8px, kẻ dưới | css:86 | `bg-base-100/95 backdrop-blur-sm` |
| Giảm chuyển động | tắt transition và cuộn mượt | css:278-280 | giữ |

### Breakpoint

| Bộ HTML | Dòng | Trong `site.css` |
| --- | --- | --- |
| `max-width: 960px`: hero, vùng quế, quà, truy xuất, chi tiết còn 1 cột; bước và chân trang 2 cột | css:253-260, 320-324 | `--breakpoint-lg: 60.0625rem` |
| `max-width: 720px`: menu xuống dòng, mọi lưới 1 cột, dải trượt thẻ rộng 78% | css:261-277, 325-329 | `--breakpoint-md: 45.0625rem` |

Viết kiểu mobile-first: mặc định là điện thoại, `md:` từ 721px, `lg:` từ 961px.

### Sửa về tiếp cận so với bản gốc (Mai quyết, dev làm theo)

| Bản gốc | Đo được | Làm |
| --- | --- | --- |
| Viền focus `gold` (css:52) | 2,56:1 trên `paper`, cần 3:1 | Nền sáng: outline 2px `primary` (5,34:1). Nền tối: `gold-light` |
| Viền ô nhập mã `#5a3d2c` trên `bark-2` (css:174) | 1,44:1 | Viền `accent` |
| Link «Bỏ qua» chỉ `.sr-only` (idx:41) | focus không thấy | Giữ cách hiện tại ở `Header.astro` (hiện khi focus) |
| Link chân trang cao 16–19px, menu 42px, link đường dẫn 18px | dưới 44px | Đệm dọc để vùng bấm ≥ 44px, không đổi cỡ chữ |
| Dải cam kết `.pledges ul` đè `margin:0` lên `.wrap` (css:110) | lệch trái ở màn rộng, thấy trong ảnh 1440 | Căn theo khung trang như các khối khác |

Chữ còn lại đạt: `ink`/`paper` 14,18; `muted`/`paper` 5,86; trắng/`primary` 6,00; `on-dark-faint`/`neutral` 5,62; trắng/`success` 7,58. `gold` trên nền sáng (2,56) chỉ dùng cho nét trang trí, không dùng làm chữ.

## (b) Trang trong bộ HTML và route

| Route | File HTML | Mức độ |
| --- | --- | --- |
| `/` | `index.html` | Có đủ |
| `/san-pham` | `san-pham.html` | Có; phân trang, rỗng, lỗi suy thêm |
| `/san-pham/[slug]` | `chi-tiet-san-pham.html` | Có; xem E7 |
| `/<slug>` | không có | Suy theo phong cách chung |
| `/lien-he` | không có (chỉ cột «Liên hệ» `idx:272`) | Suy theo phong cách chung |
| `/truy-xuat` | không có trang riêng; dùng khối `idx:245-259` | Suy từ khối truy xuất |
| `/q/[ma]` (`pages/q/[serial].astro`) | `truy-xuat.html` (tên file dễ nhầm: đây là trang kết quả quét) | Có |
| 404, 500, 503, banner cookie | không có | Suy theo phong cách chung |

## (c) Từng trang

### Thành phần dùng chung (mới, đặt ở `components/site/ui/`)

| Thành phần | Nguồn | Ghi chú |
| --- | --- | --- |
| `Icon.astro` | idx:33-38, tx:18 | `qr`, `leaf`, `hand`, `arrow`, `check`. Mỗi icon là một SVG nhúng, `aria-hidden` |
| `BrandMark.astro` | idx:38, 46 | Vòng xoáy quế, 40px (`class="size-8"` ở `/q`), màu theo chữ |
| `Kicker.astro` | css:57-59 | Gạch vàng 32×1px + nhãn 14px, **viết thường** (bỏ `uppercase` đang có ở `components/site/home/SectionHeading.astro`) |
| `PageHero.astro` | ds:64-71, css:308-310 | Dải tối: `crumbs`, `kicker`, `title` (h1), `description`, slot cho phần thêm. Trang bật `fullBleed` |
| class `btn` | css:62-74 | Cao 48px, đệm 26px. Chính: `btn-primary`. Phụ: `btn-outline` (viền `accent`, chữ `base-content`; nền tối: chữ `neutral-content`, hover `bark-2`) |
| `ImagePlaceholder.astro` (class `ph`) | css:77-83 | Nền `base-200` kẻ chéo mờ (`bark-2` trong dải tối). `aria-hidden`, không in chữ «Ảnh: …». Tỉ lệ đặt qua `class`, mặc định 4:3 |
| `CompactHeader.astro` | tx:22-28, css:231 | `SiteLayout header="compact"` dùng sẵn: link «Bỏ qua», thương hiệu nhỏ; chữ bên phải truyền qua `<span slot="header-end">` |

Cách dùng chung: tiêu đề `font-display font-medium` kèm `text-hero` / `text-title` / `text-h2` / `text-h3` (cỡ `text-xl`, `text-2xl` thêm `leading-display`); khung `mx-auto max-w-page px-gutter`, khối `py-section`; dải tối đặt `bg-neutral text-neutral-content` (kicker, đường dẫn, nút phụ, viền focus tự đổi màu theo class này).

### `/` Trang chủ (`pages/index.astro`)

| # | Khối | HTML / CSS | Component | Dữ liệu |
| --- | --- | --- | --- | --- |
| 1 | Hero nền tối, 2 cột 1.05/1; bó ống quế SVG đè góc dưới trái ảnh | idx:66-96 / css:98-106 | `components/site/home/Hero.astro`; mới `home/Quills.astro` (chép SVG idx:80-93) | Chữ cố định. Nút 1 → `#san-pham`; nút 2 (icon QR) → `#truy-xuat` |
| 2 | 3 cam kết, ngăn bằng kẻ dọc, mỗi ô có icon `qr`, `leaf`, `hand` | idx:99-105 / css:108-115 | `home/Commitments.astro` | Chữ cố định |
| 3 | Sản phẩm tiêu biểu: dải trượt 4 thẻ (≤960: 2,2 thẻ; ≤720: 78%), nút trước/sau, dòng đếm và «Xem tất cả sản phẩm» | idx:108-191, 278-302 / css:126-140, 282-305 | `home/Featured.astro`, `ProductCard.astro`; mới `lib/carousel.ts` | `GET /api/public/products?featured=true`, bù bằng sản phẩm mới như hiện tại. Số lượng: E13 |
| 4 | Hành trình 4 bước, nền tối, số lớn và đường nối; ≤960: 2 cột; ≤720: 1 cột | idx:194-207 / css:142-149, 256-257, 271-272 | `home/Journey.astro` | Chữ cố định. Khối này **không có ảnh** (bỏ `Placeholder` đang có) |
| 5 | Vùng quế: ảnh 4:3 trái, chữ phải, 9 viên tên xã, ghi chú | idx:210-224 / css:151-158 | `home/Region.astro` | Chữ cố định |
| 6 | Quà doanh nghiệp: khung viền vàng trên nền `base-200`, ảnh trái 1.2, chữ phải nền `surface` | idx:227-243 / css:160-165 | `home/Gifts.astro` | Nút Zalo từ `BUSINESS.phone` (`zalo.ts`); chưa có số thì ẩn nút |
| 7 | Kiểm tra mã: nền tối, 2 cột, tiêu đề trái, nhãn + ô + nút phải | idx:246-259 / css:167-176 | `home/TraceCheck.astro` | Giữ `action="/truy-xuat"`, `name="ma"`, `maxlength="40"` (E10). Thêm `placeholder="VD: K7Q2-MX9P-AT"` |

Đầu khối 3 và 4: kicker + h2 bên trái, đoạn mô tả bên phải, căn đáy (css:121-124).

**Thẻ sản phẩm** (idx:118-125; dùng ở 3 trang): ảnh 4:5 → nhãn loại hàng (`goods_type_name`, #218 đang thêm vào API) → h3 tên → mô tả 15px → chân thẻ có kẻ trên: giá bên trái, huy hiệu viên `spec` bên phải. Cả thẻ bấm được. Giá `null`: «Liên hệ» (bản gốc «Liên hệ báo giá», ds:134). Viền focus bao cả thẻ.

**Dải trượt:** vùng cuộn có `tabindex="0"`, `role="region"`, `aria-label`; mũi tên trái/phải cuộn. Nút khóa (`disabled`) ở hai đầu. Tắt JS thì ẩn hai nút, vẫn cuộn tay được. Đủ chỗ, không cuộn thì ẩn hai nút.

| Trạng thái | Hiển thị |
| --- | --- |
| Đang tải | Không có (render ở server) |
| Chưa có sản phẩm | Giữ «Sản phẩm đang được cập nhật.», ẩn dải trượt và dòng đếm, vẫn có «Xem tất cả sản phẩm» |
| API lỗi | Giữ cách hiện tại (503 + `ErrorState`) |
| Tên, mô tả dài | Tên xuống dòng, không cắt; mô tả `line-clamp-3` |
| Sản phẩm không ảnh | Khung 4:5 ảnh chờ |

### `/san-pham` (`pages/san-pham/index.astro`)

| # | Khối | HTML / CSS | Component | Dữ liệu |
| --- | --- | --- | --- | --- |
| 1 | Dải tối: đường dẫn, kicker «Bộ sưu tập», h1, mô tả | ds:64-71 / css:308-310 | `ui/PageHero.astro`, `Breadcrumb.astro` | h1 = `listHeading()`; khi không lọc: «Tất cả sản phẩm từ quế Văn Yên» |
| 2 | Hàng nút lọc dạng viên cao 44px, đang chọn nền tối; số sản phẩm ở phải | ds:75-78 / css:311-317, 328 | trong trang | Vẫn là **link** theo `GOODS_TYPES` (không JS), `aria-current` (E8) |
| 3 | Lưới thẻ | ds:79-153 / css:127 | `ProductCard.astro` | `GET /api/public/products` |
| 4 | Phân trang | không có | trong trang | Suy: hai nút phụ, chữ «Trang N» ở giữa |

Đáy khối 96px (ds:73). Rỗng: giữ hai câu hiện có, căn giữa, đệm `py-16`. Lỗi: `ErrorState`. Nhiều nút lọc ở màn hẹp: xuống dòng.

### `/san-pham/[slug]` (`pages/san-pham/[slug].astro`)

| # | Khối | HTML / CSS | Component | Dữ liệu |
| --- | --- | --- | --- | --- |
| 1 | Đường dẫn, dấu `/` vàng | ct:73-75 / css:190-193 | `Breadcrumb.astro` | `crumbs` |
| 2 | Ảnh: cột thumbnail 84px bên trái + ảnh chính 4:5, dính khi cuộn; ≤960 hết dính; ≤720 thumbnail thành hàng 4 ô dưới ảnh | ct:79-87 / css:195-200, 259, 275-276 | mới `ProductGallery.astro`, dùng `Picture.astro` | `product.images`. Giữ cuộn `scroll-snap`; thumbnail là link `#anh-N` (không cần JS), viền `primary` cho ảnh đầu |
| 3 | Kicker loại hàng, h1, dòng «quy cách · Mã SP», giá 28px | ct:90-93 / css:201-203 | trong trang | `goods_type_name`, `name`, `spec`, `sku`, `retail_price`. Giữ huy hiệu Còn/Hết hàng ngay dưới giá |
| 4 | Chọn dung tích | ct:95-101 | không làm (E7) | |
| 5 | Nút mua: 3 cột (≤720: 1 cột), nút đầu là chính, còn lại nút phụ; dòng gợi ý mua sỉ | ct:103-111 / css:212-214, 274 | `BuyButtons.astro` | `buy_links`; chữ «Mua trên Shopee», «TikTok Shop», «Đặt qua Zalo». Bọc `id="mua"`. Dòng gọi điện chỉ hiện khi có SĐT thật. Ở cột hẹp bản gốc làm chữ nút xuống 2 dòng (ảnh 1440): dùng `flex-wrap`, mỗi nút `min-w-44 flex-1` |
| 6 | Mô tả ngắn | ct:113 | trong trang | `short_description` |
| 7 | Hộp «Nguồn gốc» viền vàng | ct:116-125 / css:215-219 | mới `OriginCard.astro` khi có dữ liệu | `origin` đang `null` (E7) |
| 8 | Mục gập kẻ ngang, dấu + / –, mục đầu mở | ct:127-144 / css:220-226 | trong trang | «Câu chuyện sản phẩm» = `story_html`, «Cách dùng» = `usage_html`; thiếu thì ẩn mục. Hai mục còn lại: E7 |
| 9 | «Có thể bạn cũng thích», 3 thẻ | ct:148-155 | `ProductCard.astro` | `otherProducts()`; rỗng thì ẩn khối |

404 và 503: giữ logic hiện tại, hiển thị bằng `ErrorState`.

### `/<slug>` và `/lien-he` (`pages/[slug].astro`), suy theo phong cách chung

- `PageHero`: đường dẫn, h1 = `page.title` (không kicker, không mô tả).
- Thân: cột `max-w-[42rem]` trong khung trang, `py-section`. `.prose-vyc`: h2 display 26px, h3 display 20px, link `primary` gạch chân (đổi màu ở `site.css`), trích dẫn kẻ trái `accent`.
- Bảng hoặc URL dài trong nội dung: `overflow-x-auto`, `break-words`.
- `/lien-he`: cùng mẫu, nội dung từ `site_page`. Không dựng form (không có backend).
- Lỗi 503: `ErrorState`. Không có trang: 404.

### `/truy-xuat` (`pages/truy-xuat.astro`), suy từ `idx:245-259`

- `PageHero` kicker «Kiểm tra sản phẩm», h1 «Truy xuất nguồn gốc», mô tả hiện có.
- Form đặt trong dải tối đó, kiểu `.trace-form` (css:170-176): nhãn, ô cao 52px chữ hoa giãn cách, nút chính. Màn hẹp: nút xuống dòng.
- Lỗi nhập: hộp cảnh báo (`warn-*`) ngay dưới ô, giữ `role="alert"`, `aria-invalid`.
- Chức năng chưa mở (`_Closed`): trang nền sáng, tiêu đề display, số liên hệ.

### `/q/[ma]` (`pages/q/*`)

Một cột `max-w-[32.5rem]`, ưu tiên điện thoại.

| # | Khối | HTML / CSS | File | Dữ liệu |
| --- | --- | --- | --- | --- |
| 1 | Thương hiệu nhỏ bên trái, «Mã: …» bên phải | tx:22-28 / css:231 | `[serial].astro`: `header="compact"`, mã ở slot `header-end` | `code` |
| 2 | Khối xanh «Sản phẩm chính hãng», icon `check` 36px | tx:35-38 / css:232-235 | `_Genuine.astro` | `view.kind === "genuine"`, `role="status"` |
| 3 | Cảnh báo quét nhiều | tx:41 / css:236 | `[serial].astro` | `view.warning` |
| 4 | Ảnh vuông 96px + tên h1 + «Lô …» | tx:43-49 / css:237-239 | `_ProductInfo.astro` | `product`, `lot.code` |
| 5 | Thông tin lô (`dl` 2 cột) | tx:51-58 / css:217-219, 240-241 | `_ProductInfo.astro` | ngày sản xuất, hạn dùng. Dòng «Nguyên liệu» không có dữ liệu: bỏ |
| 6 | Vùng nguyên liệu + 3 ảnh vuông | tx:60-74 / css:242-243 | `_Genuine.astro` | `area` (Xã, Địa danh cũ, Năm trồng), `farmerNames` thành dòng «Hộ trồng» |
| 7 | Hành trình (timeline) | tx:76-83 / css:244-248 | chưa làm (E11) | |
| 8 | Chứng nhận | tx:86-88 | `_Genuine.astro` | `certificates`; rỗng thì ẩn |
| 9 | Câu chuyện | tx:90-93 | `_Genuine.astro` | `story_excerpt` |
| 10 | «Mua lại sản phẩm này» (chính), «Xem các sản phẩm khác» (phụ) | tx:95-98 / css:249 | `_Genuine.astro` | `product.slug` |
| 11 | Số lần kiểm tra và ngày đầu | tx:100 / css:250 | `_Genuine.astro` | `scan.count`, `scan.first_scanned_at` |

Thứ tự khối giữ theo TK 8.4 (đã trùng). Mã dài hoặc tên dài: `break-words`, `dd` có `min-w-0`.

| Trạng thái | Hiển thị |
| --- | --- |
| Không có mã, chưa kích hoạt, đã hủy | Hộp `warn-*`, h1 là câu trong `MESSAGES`, số liên hệ, nút «Nhập mã khác» |
| Thu hồi | Hộp `recall-*` viền 2px, `role="alert"`, rồi khối 4 và 5 |
| API lỗi | `ErrorState` |
| Chạy dữ liệu mẫu | Giữ `_DemoBanner` trên cùng, kiểu hộp `warn-*`, chữ đậm |

### 404, 500, 503, banner cookie (suy theo phong cách chung)

- `ErrorState`: căn giữa, `py-section`, h1 display, đoạn `muted`, nút chính.
- `ConsentBanner`: nền `surface`, kẻ trên `accent`, hai nút **cùng kiểu** như hiện tại (không ưu tiên «Đồng ý»).

Không trang công khai nào cần quyền, nên không có trạng thái «không có quyền».

## (d) Đầu trang và chân trang

### Đầu trang (`idx:43-61`, css:85-95, 261-268)

```text
≥961   [◎ Quế Văn Yên      ] Trang chủ  Sản phẩm  Câu chuyện  Vùng quế  Quà tặng  Truy xuất  [Mua ngay]
        Hương quế bản địa · Yên Bái
≤720   [◎ Quế Văn Yên]                              [Mua ngay]
       Trang chủ · Sản phẩm · Câu chuyện · Vùng q…   ← cuộn ngang
```

- Dính đỉnh, nền mờ, cao tối thiểu 76px.
- Logo: `BrandMark` màu `primary` + tên display + dòng phụ (ẩn ≤720, nên hết chuyện dòng phụ xuống 2 dòng ở #2573).
- Menu 15px, trang hiện tại và hover có gạch chân vàng; đặt `aria-current="page"`.
- Một nút «Mua ngay»: → `/san-pham`; ở danh sách → `#tat-ca`, ở chi tiết → `#mua` (khi có link mua).
- Đích menu: E2. Menu điện thoại: E3.

### Chân trang (`idx:263-276`, css:178-187, 258, 273)

Nền tối, 4 cột `1.4fr 1fr 1fr 1fr` (≤960: 2; ≤720: 1).

| Cột | Nội dung bản gốc | Nguồn |
| --- | --- | --- |
| 1 | Logo (`gold-light`), tên doanh nghiệp, địa chỉ | `BUSINESS` |
| 2 «Sản phẩm» | Tất cả, Tinh dầu quế, Túi thơm vụn quế, Ống quế nhỏ, Quà tặng doanh nghiệp | link lọc như `Footer.astro` hiện tại |
| 3 «Mua ở đâu» | Shopee, TikTok Shop, Zalo, Facebook | `sameAs`, ẩn cột khi rỗng (còn 3 cột) |
| 4 «Liên hệ» | SĐT, email, Kiểm tra mã | `BUSINESS`; thêm «Trang liên hệ» |

Dòng cuối: bản quyền bên trái, link chính sách bên phải, 13px. Khác biệt: E4.

## (e) Khác biệt đã chốt

Lead chốt E1–E13 theo đề xuất của Mai (#2586).

| # | Khác biệt | Chốt |
| --- | --- | --- |
| E1 | Trà quế, Bột quế «Sắp ra mắt · Nhận tin khi mở bán», link `#` (idx:166-182, ds:136-152). Hệ thống không có trạng thái này, không có chỗ nhận tin | Bản HTML trả lời là **giữ**. Làm 2 thẻ tĩnh ở frontend, không link, không hover, bỏ huy hiệu «Nhận tin khi mở bán». Tự ẩn khi đã có sản phẩm đăng thuộc loại Trà / Bột |
| E2 | Menu bản gốc trỏ neo trang chủ cho «Câu chuyện», «Vùng quế», «Truy xuất»; `Header.astro` đang trỏ `/cau-chuyen`, `/vung-que-van-yen`, `/truy-xuat` | Giữ trang riêng (có nội dung, được lập chỉ mục). Chỉ «Quà tặng» trỏ `/#qua-tang` |
| E3 | Điện thoại: bản gốc là dải menu cuộn ngang (css:262-263); hiện tại là nút «Menu» `<details>` | Theo bản gốc, thêm mờ dần ở mép phải để thấy còn mục |
| E4 | Chân trang gốc không có MST, đổi trả, vận chuyển; có «Điều khoản» (không có trang). Trang chi tiết chỉ có 1 dòng (ct:158-162); `/q` không có đầu, chân trang | Giữ đủ theo frontend-seo.md 7.4 (cần cho Google Ads), mọi trang chung một chân trang, không link `/dieu-khoan`. `/q`: đầu trang rút gọn (khối 1), vẫn giữ chân trang |
| E5 | Font: bản gốc 6 kiểu, 2 họ. Ngân sách ≤ 50 KB/trang. Riêng 400+700 đang dùng (latin + vietnamese) đã 67 320 byte | Tải BVP 400, 600 và Playfair 500, 500 nghiêng (500 của BVP dùng 400; Playfair 600 dùng 500). Nới ngân sách font; số mới đo sau khi cài `@fontsource/playfair-display` (chưa có trong repo nên chưa đo). `/q` phải vẫn dưới 300 KB (TK 8.4) |
| E6 | Màu chính đổi từ xanh lá `#0f6b3a` (frontend-seo.md 4.1) sang nâu quế | Theo bản HTML cho trang công khai; sửa tài liệu 4.1, 4.2. `/quan-ly` giữ xanh |
| E7 | Chi tiết sản phẩm: chọn dung tích (mỗi dung tích là một sản phẩm riêng, không có biến thể); «Lưu ý an toàn», «Quy cách và bảo quản» không có trường API; «Nguồn gốc» chờ GĐ3 | Bỏ chọn dung tích. Ẩn hộp «Nguồn gốc». «Quy cách» hiện `spec`, `unit`. Lưu ý an toàn để sếp ghi trong «Cách dùng», không viết cứng cho mọi loại hàng |
| E8 | Bộ lọc gốc: Tất cả, Tinh dầu, Túi thơm, Quế nguyên vỏ, Quà tặng, Trà · Bột; hệ thống có Tinh dầu, Túi thơm, Trà, Bột, Ống quế, Quế khô XK. Không có loại «Quà tặng». API không trả tổng số | Giữ loại hàng thật, chỉ đổi kiểu. Chỉ hiện «N sản phẩm» khi danh sách một trang |
| E9 | «Hộp quà», «Quế vỏ khô phân loại» là thẻ viết tay trong HTML | Là sản phẩm thường, sếp nhập trong quản lý; không viết cứng |
| E10 | Form gốc gửi `/q/?code=`, `maxlength 14` (idx:253-255) | Giữ `/truy-xuat?ma=` đang chạy |
| E11 | `/q` có «Hành trình», «Nguyên liệu», câu «Mã đã được xác thực bởi Quế Văn Yên»; DTO không có dữ liệu hành trình | Bỏ hành trình và dòng nguyên liệu tới GĐ2. Dòng phụ khối xanh dùng nguyên câu gốc |
| E12 | Logo và favicon hiện tại khác dấu vòng xoáy | Thay `public/logo.svg`, `favicon.svg` bằng `i-mark` |
| E13 | Bản gốc 8 thẻ tiêu biểu (ghi chú 5–10, idx:114); `HOME_LIMIT = 6` | Nâng lên 8; dòng đếm theo số thật |

## (f) Chia việc cho dev

Điều kiện: #218, #219, #221 đã commit (cùng đụng các file dưới).

| Task | Vùng sửa (dưới `frontend/`) | Việc | Chờ |
| --- | --- | --- | --- |
| T1 (#223) Theme, font, thành phần chung. **Chạy một mình** | `package.json`, `pnpm-lock.yaml`, `src/styles/site.css`, `src/layouts/SiteLayout.astro`, `src/components/site/ui/**`, `src/components/site/Breadcrumb.astro`, `lighthouserc.cjs`, `../scripts/check-budget.mjs`, `../docs/kien-truc/frontend-seo.md`, file này (mục e, f và cách dùng `ui/*`) | Mục (a), font, `ui/*`, đường dẫn. `SiteLayout` thêm prop `fullBleed` (mặc định tắt, `<main>` bỏ `max-w-6xl px-4 py-6`) và `header="compact"` (mặc định `full`); từng trang bật dần | |
| T2 Đầu trang, chân trang | `src/components/site/{Header,Footer,ConsentBanner}.astro` và test, `src/lib/pages.ts`, `public/{logo,favicon}.svg` | Mục (d), banner cookie | T1 |
| T3 (#225) Trang chủ | `src/components/site/home/**`, `src/components/home/**`, `src/pages/index.astro`, `src/lib/carousel.ts`, `src/lib/products.ts` | 7 khối, dải trượt. Giữ hàm `salesChannels` (chân trang đang dùng) | T1, #218. Dùng thẻ của T4a |
| T4a (#226) Thẻ và danh sách sản phẩm | `src/pages/san-pham/{index.astro,_render.test.ts}`, `src/components/site/ProductCard.astro` và test, `src/lib/catalog-list.ts` và test | Thẻ (làm trước), danh sách. Giữ `listHref`, `otherProducts`, `OTHER_LIMIT` | T1 |
| T4b (#227) Chi tiết sản phẩm | `src/pages/san-pham/[slug].astro`, `src/components/site/{BuyButtons,Picture,ProductGallery}.astro` và test, `src/lib/buy.ts` và test | Trang chi tiết. Giữ API của `Picture` (`pages/q/*` dùng), `buyLinkLabel`, `withUtm`. Cần sửa `_render.test.ts` thì ghi lên thẻ #226 | T1 |
| T5 Trang tĩnh, truy xuất, lỗi | `src/pages/{[slug],truy-xuat,404,500}.astro`, `src/pages/q/**`, `src/components/site/ErrorState.astro` | Phần còn lại | T1 |

- T2, T3, T4a, T4b, T5 chạy song song, không trùng file. `ui/**`, `Breadcrumb.astro`, `SiteLayout.astro` và `site.css` thuộc T1: các task sau chỉ import, thiếu token thì báo Lead.
- `.prose-vyc` nằm trong `site.css`, T1 đã làm theo mục trang tĩnh. T5 bỏ `[&_h2]:text-2xl [&_h3]:text-xl` ở `[slug].astro`.
- Nghiệm thu mỗi task: chụp 1440 và 390 đặt cạnh ảnh `thiet-ke-goc-*`; không tràn ngang; đi hết bằng bàn phím; chạy bản build (CSP và `assetsInlineLimit` không lộ ở `astro dev`).
