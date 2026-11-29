# Nội dung nháp trang tĩnh

Bản nháp 6 trang tĩnh của website. Mỗi file `<slug>.md` gồm front-matter (`slug`, `title`, `seo_title` ≤ 70 ký tự, `seo_description` ≤ 170 ký tự) và thân Markdown, tương ứng các trường của `site_page` ([TK mục 4](../thiet-ke-chi-tiet.md)).

Nạp vào website bằng lệnh `seed_site_pages` ([KT-VH mục 5.1](../kien-truc/van-hanh.md)). Trang đã nạp thì sửa ở `/quan-ly/trang-tinh`; sửa file ở đây không cập nhật trang đó.

## Trước khi xuất bản

1. Điền hết mọi chỗ `[CẦN SẾP ĐIỀN: ...]`; chỗ nào không áp dụng thì xóa cả câu hoặc cả mục.
2. Rà các câu ở mục «Cần sếp xác nhận».
3. Đối chiếu trang bảo mật với website đã làm xong (xem mục «Đối chiếu với code»).

Sửa trong thân bài: chỉ dùng h2 (`##`), h3 (`###`), đoạn, danh sách, in đậm, in nghiêng, trích dẫn và link. Bảng, ảnh, h1, h4 và HTML không hiển thị đúng vì `backend/core/markdown.py` không hỗ trợ hoặc lọc bỏ. Để một dòng trống trước mỗi danh sách.

## Nguồn

Viết tắt: **TK** = `docs/thiet-ke-chi-tiet.md`; **LT** = `docs/lo-trinh-chuyen-doi-so.md`; **KT-FE**, **KT-BE**, **KT-VH** = `docs/kien-truc/frontend-seo.md`, `backend.md`, `van-hanh.md`; **CL** = «Chiến lược phát triển sản phẩm thành phẩm từ quế Văn Yên» (docx, `D:\Sản phẩm quế\Chiến lược`); **ST** = sổ tay «Công thức sản xuất Tinh dầu & Túi thơm Quế Văn Yên» (PDF, `D:\Sản phẩm quế`).

| Slug | Nguồn đã dùng | Cần sếp điền |
| --- | --- | --- |
| [`cau-chuyen`](cau-chuyen.md) | CL (gia đình nhiều đời, bán thô sang thành phẩm, định vị, không tuyên bố công dụng y tế, tên loài quế); ST (sản phẩm, thành phần, thời gian ủ); TK 8.4 | Thôn, xã, số đời và năm bắt đầu, công việc với cây quế, kỷ niệm hoặc người muốn nhắc tên; người sáng lập và lý do về làm quế; sản phẩm đang bán thật |
| [`vung-que-van-yen`](vung-que-van-yen.md) | LT (sáp nhập tỉnh, 9 xã, hai luồng nguồn hàng, sàng lọc lần 2, dữ liệu đồi); CL (chỉ dẫn địa lý 01/2010, 57.000 ha, người Dao); TK 7.4, 8.4 | Đất, khí hậu, độ cao, nét riêng; trồng và chăm sóc, phân bón và thuốc; mùa bóc, cách bóc, phơi sấy, bảo quản; nguồn tinh dầu quế |
| [`lien-he`](lien-he.md) | KT-FE 7.4 (trường thông tin, bản đồ OSM); TK 8.2, 8.4; CL (kênh bán, quà doanh nghiệp, in logo) | Tên đăng ký, địa chỉ, mã số thuế, điện thoại, Zalo, email, giờ làm việc, link bản đồ; link kênh bán; nhận in logo và đại lý không, đầu mối đơn sỉ |
| [`chinh-sach-bao-mat`](chinh-sach-bao-mat.md) | TK 4 (`buyer`, `scan_event`), 6.6, 8.3, 11; KT-FE 7.1–7.3; KT-BE 5.1; KT-VH (nhật ký 30 ngày, lọc IP và cookie) | Ngày áp dụng; tên và địa chỉ đơn vị; thời gian lưu GA4; bên nhận dữ liệu, chuyển ra nước ngoài; thời hạn lưu người mua và lượt quét; thời hạn phản hồi; email và điện thoại |
| [`chinh-sach-doi-tra`](chinh-sach-doi-tra.md) | KT-FE 7.4; TK 7.4, 8.4 (thu hồi, mã bất thường) | Ngày áp dụng; trường hợp, thời hạn, điều kiện đổi trả; thời gian phản hồi, địa chỉ nhận hàng; phí và hoàn tiền; phí và hoàn tiền với hàng thu hồi |
| [`chinh-sach-van-chuyen`](chinh-sach-van-chuyen.md) | KT-FE 7.4, 7.5 (không bán trực tiếp, dẫn sang kênh mua) | Ngày áp dụng; khu vực; thời gian, đơn vị vận chuyển; phí; thanh toán; thời hạn báo sự cố; kiểm hàng, thất lạc; đơn quà doanh nghiệp |

## Cần sếp xác nhận

Các câu này lấy từ tài liệu kế hoạch hoặc là đề xuất của người viết, chưa chắc đúng với thực tế:

- **Tên thương hiệu.** Tiêu đề SEO đang dùng «Quế Văn Yên». CL đề xuất tên thương hiệu không chứa chữ «Văn Yên» và nêu phải xin quyền dùng chỉ dẫn địa lý «Quế Văn Yên» trên bao bì.
- **Câu chuyện gia đình** («nhiều đời làm quế», lý do làm thành phẩm): lấy từ định vị trong CL.
- **57.000 ha, lớn nhất cả nước, chỉ dẫn địa lý 01/2010:** CL dẫn báo chí, đội chưa kiểm lại nguồn gốc; số 57.000 ha tính cho huyện Văn Yên cũ và bài đã ghi rõ như vậy.
- **Sản phẩm:** danh sách theo ST (17/11/2026). CL (18/11/2026) lại nêu tinh dầu phối quế, sả, màng tang, túi thơm vụn quế và hộp quà.
- **Quy trình:** thời gian ủ, sàng lọc lần 2, chỉ dùng quế vùng kiểm soát, mỗi đồi có mã là quy định trong tài liệu; chỉ giữ nếu xưởng làm đúng vậy. Sản phẩm thử nghiệm chưa qua quy trình thì chưa nên giới thiệu.
- **Chính sách:** yêu cầu khách gửi ảnh, các bước đổi trả, ngừng dùng khi mã bất thường, kiểm tra kiện hàng, đổi hàng thu hồi theo thông báo trên trang truy xuất.
- **Pháp lý:** trang bảo mật là bản nháp kỹ thuật, nên cho người rành luật bảo vệ dữ liệu cá nhân rà trước khi đăng.

## Đối chiếu với code

Trang bảo mật mô tả hệ thống **theo thiết kế**; nhiều phần chưa làm lúc viết (banner cookie, GTM, trang truy xuất, đơn hàng, che thông tin người mua, sao lưu). Trước khi xuất bản, kiểm lại:

- Banner có hai nút «Đồng ý», «Chỉ cần thiết», footer có link «Cài đặt cookie».
- GTM chỉ tải sau khi khách bấm «Đồng ý»; chưa chọn hoặc chọn «Chỉ cần thiết» thì không có yêu cầu nào tới Google.
- Lượt quét chỉ lưu IP đã băm; nhật ký không có IP gốc và cookie, giữ 30 ngày; sao lưu giữ 30 bản.
- Link «Cài đặt cookie» theo KT-FE 7.2 trỏ tới `/chinh-sach-bao-mat#rut-lai-dong-y`. Bộ render Markdown hiện không sinh `id` cho tiêu đề, nên neo này cần code xử lý (mục «Cách rút lại đồng ý»).
