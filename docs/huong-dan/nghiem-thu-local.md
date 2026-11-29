# Chạy thử hệ thống trên máy của bạn (Windows)

Dành cho người nghiệm thu. Dữ liệu trên bản này là dữ liệu thử, nằm trong máy bạn, xoá làm lại thoải mái.

## 1. Máy cần có

- Windows 10 hoặc 11, đã cài **Docker Desktop** và đã mở nó lên (góc dưới bên trái báo **Engine running**).
- RAM từ 8 GB, ổ đĩa trống khoảng 5 GB.
- Mạng internet cho mỗi lần bật (hệ thống tải thành phần cần dùng).
- Không cần cài thêm Python, Node hay cơ sở dữ liệu.

## 2. Bật hệ thống

Hệ thống trên máy bạn chạy **mã đã commit** (bản đội đã làm xong và lưu lại), không đọc phần đội đang sửa dở. Đội sửa tiếp thì bản của bạn giữ nguyên cho tới khi bạn chạy lệnh cập nhật.

1. Mở thư mục dự án trong File Explorer (thư mục có các thư mục con `backend`, `frontend`, `deploy`). Bản đang phát triển phần website nằm ở:

   `C:\Users\VTIT\.proteam\worktrees\2080a5be-add9-4017-8507-df9dcf6318c6\7021cf1b-19e5-48f9-b7e9-ffc6be889f6e`

2. Bấm vào thanh địa chỉ của File Explorer, gõ `powershell` rồi Enter. Một cửa sổ nền xanh hoặc đen mở ra đúng thư mục đó.
3. Dán dòng sau rồi Enter:

   ```powershell
   powershell -ExecutionPolicy Bypass -File deploy\local\nghiem-thu.ps1
   ```

4. Chờ tới khi hiện chữ **HỆ THỐNG ĐÃ SẴN SÀNG**. Lần đầu thường mất 2–10 phút tùy mạng, các lần sau nhanh hơn. Trong lúc chờ, màn hình chạy nhiều dòng tiếng Anh là bình thường.

Cuối màn hình có phiên bản đang chạy, địa chỉ, hai tài khoản và mật khẩu.

Muốn nạp thêm nháp các trang tĩnh (trang đã có thì giữ nguyên), thay `deploy\local\nghiem-thu.ps1` bằng `scripts\chay-local.ps1` trong lệnh trên. Cách này không in mật khẩu ra màn hình; xem mật khẩu trong file `deploy\local\.env`.

### Cập nhật lên bản mới nhất

Khi đội báo đã làm xong thêm phần mới:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\chay-local.ps1 cap-nhat
```

Lệnh lấy commit mới nhất của thư mục này, dựng lại máy chủ và website (web ngừng khoảng 1–2 phút), cập nhật cơ sở dữ liệu. Phiếu, trang tĩnh, tài khoản và mật khẩu được giữ. Dòng **Phiên bản** cho biết bản nào đang chạy. Thấy câu «Thư mục có thay đổi chưa commit» là bình thường: phần đang sửa dở không được đưa vào.

### Khi bị kẹt

Gặp «Hệ thống đang bận hoặc trả lỗi không đọc được», trang trắng hay lỗi 500 kéo dài:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\chay-local.ps1 khoi-dong-lai
```

Lệnh khởi động lại, giữ nguyên phiên bản và dữ liệu. Vẫn lỗi thì chạy lệnh `nhat-ky` (mục 7) và gửi đội.

## 3. Địa chỉ và đăng nhập

| Trang | Địa chỉ |
| --- | --- |
| Website cho khách | <http://localhost:4321/> |
| Quản lý (đăng nhập) | <http://localhost:4321/quan-ly> |
| Kiểm tra máy chủ, đúng thì hiện `{"status": "ok"}` | <http://localhost:8000/api/health> |

Luôn gõ `localhost`. Gõ `127.0.0.1` thì không đăng nhập và lưu được.

| Vai | Tên đăng nhập | Xem được gì |
| --- | --- | --- |
| Chủ doanh nghiệp | `chu` | Tất cả, gồm giá và tiền |
| Nhân viên xưởng | `xuong` | Nhập, xuất, tồn kho, kiểm kê; một phần danh mục; không có bảng giá |

Mật khẩu do máy bạn tự sinh ở lần chạy đầu, in ra cuối màn hình và lưu trong file `deploy\local\.env` (mở bằng Notepad; `NT_OWNER_PASSWORD` là của `chu`, `NT_WORKSHOP_PASSWORD` là của `xuong`). Muốn đổi: sửa trong file (từ 8 ký tự, không có dấu cách) rồi chạy lại lệnh ở mục 2.

Muốn mở hai vai cùng lúc: một vai ở cửa sổ thường, vai kia ở cửa sổ ẩn danh (Ctrl+Shift+N).

## 4. Dữ liệu có sẵn

- Danh mục: loại hàng, nguyên liệu Vỏ quế và Quế vụn (mỗi loại 3 hạng), phụ liệu, công thức, 9 xã vùng Văn Yên.
- Một sản phẩm mẫu đã đăng lên website: Tinh dầu quế Văn Yên 10 ml (ảnh chỉ là khối màu).
- Ba người bán mẫu ở «Thôn Mẫu, Châu Quế»: **Nguyễn Văn Hùng** (hộ dân, vùng kiểm soát, 1 đồi), **Đặng Thị Mai** (hộ dân, vùng kiểm soát, 2 đồi), **Thương lái Bình** (hàng chung).
- Một khách mua: **Công ty xuất khẩu (mẫu)**, cùng các khách «Khách lẻ», Shopee, TikTok Shop, Lazada.
- Giá mẫu (đồng/kg), ghi cho ngày chạy lần đầu. Ví dụ Vỏ quế loại 1 mua 45.000.

Hôm sau vào màn nhập hàng sẽ thấy báo «Chưa có giá hôm nay, đang dùng giá ngày …». Đó là đúng thiết kế. Muốn nhập giá mới: đăng nhập `chu`, vào **Danh mục → Bảng giá**.

## 5. Việc cần bấm thử

Làm lần lượt từ trên xuống vì bước sau dùng dữ liệu của bước trước. Số mục trong ngoặc là mục của tài liệu thiết kế.

### Nhập quế (mục 6.2)

| Mã | Đăng nhập | Bấm thử | Kết quả đúng |
| --- | --- | --- | --- |
| AC-01 | `xuong` | **Nhập hàng** → gõ `hung` → chọn Nguyễn Văn Hùng → Vỏ quế → Loại 1 → gõ `120,5` → Enter → **Lưu và in** | Có phiếu mã PN-…, một lô NL-…, 120,5 kg, 5.422.500 đ; hiện trang in phiếu và tem lô có mã QR |
| AC-02 | `xuong` | Lập một phiếu mới cho Hùng, thêm ba dòng Loại 1, 2, 3 rồi lưu. Sau đó mở **Xem tồn kho** | Một phiếu, ba lô riêng; tồn kho tách đúng theo loại |
| AC-03 | `xuong` | Lập phiếu cho Thương lái Bình | Lô thuộc hàng chung; tem lô in chữ **CHUNG** |
| AC-04 | `xuong`, rồi `chu` | Ở màn nhập hàng bấm **+ Người bán mới**, tạo một hộ dân, lập phiếu cho người đó. Đăng nhập `chu`, mở trang chủ quản lý | Lô là hàng chung; chủ thấy «1 người bán chờ duyệt» |
| AC-05 | `xuong` | Cần phiếu của **ngày hôm trước**: lập phiếu hôm nay, hôm sau vào **Phiếu nhập**, chọn «Từ ngày» là hôm trước và thử sửa | Xưởng không sửa được, có câu «Chỉ chủ doanh nghiệp được sửa phiếu ngày trước». Đăng nhập `chu` thì sửa được |

Nên thử thêm ở **Phiếu nhập**: hủy một phiếu trong ngày (có hỏi xác nhận); chủ hủy phiếu ngày trước phải ghi lý do.

### Xuất quế khô (mục 6.3)

| Mã | Đăng nhập | Bấm thử | Kết quả đúng |
| --- | --- | --- | --- |
| AC-06 | `xuong` lập một lô, rồi `chu` xuất | Trước hết nhập một phiếu Vỏ quế, 1250 kg, ghi lại mã lô NL-…. Đăng nhập `chu` → **Xuất hàng** → **Quế khô** → chọn Công ty xuất khẩu (mẫu) → Vỏ quế → Loại 2 → gõ mã lô rồi Enter → số cân `1180` → **+ Thêm dòng** → **Lưu và in** | Dòng hiện «Cân lúc mua 1.250 kg → cân lúc bán 1.180 kg (94,4%)»; lô chuyển sang đã bán, quét lại bị báo đã bán |

Phân quyền: mở màn xuất bằng `xuong` thì không thấy dòng phần trăm của chủ; ở **Xem tồn kho** xưởng không thấy giá.

Phải bấm **+ Thêm dòng** trước khi **Lưu và in**: gõ số cân xong bấm lưu ngay thì hệ thống chưa cho, đây là chủ ý.

### Tồn kho và kiểm kê (mục 6.5)

| Mã | Đăng nhập | Bấm thử | Kết quả đúng |
| --- | --- | --- | --- |
| Tồn kho | cả hai | **Xem tồn kho**, bấm vào ô số kg | Bảng theo nguyên liệu và loại, tách «Vùng kiểm soát» và «Hàng chung»; bấm ô ra danh sách lô |
| AC-07 | `xuong` | Để kho còn khoảng 10 lô (một phiếu thêm được nhiều dòng). Vào **Kiểm kê**, gõ từng mã lô rồi Enter, **chừa lại một mã**, bấm **Kiểm tra** | Báo thiếu đúng lô đã chừa; số tồn kho không đổi |

Không có máy quét thì gõ mã lô bằng bàn phím, ví dụ `NL-2611-0001` (lấy mã thật ở **Xem tồn kho**).

### Danh mục

Đăng nhập `chu`, mở **Danh mục** trên thanh đầu trang: người bán và đồi quế, sản phẩm (thử [tải ảnh sản phẩm](tai-anh-san-pham.md)), nguyên liệu, công thức, phụ liệu, địa bàn, khách hàng, bảng giá. Đăng nhập `xuong` thì không có các mục chỉ dành cho chủ.

## 6. Chưa có hoặc đang làm dở (không phải lỗi)

- Màn **Xem tồn kho** đội còn đang hoàn thiện lúc viết hướng dẫn này, có thể còn thay đổi.
- Nhập phụ liệu, xuất thành phẩm, lệnh sản xuất, tem chai và truy xuất QR cho khách: giai đoạn 2 trở đi. Mục «Truy xuất nguồn gốc» và vài liên kết cuối trang website chưa có trang đích.
- Website chưa có trang danh sách sản phẩm (`/san-pham` báo không tìm thấy); mở sản phẩm từ trang chủ. Địa chỉ, số điện thoại ở chân trang đang ghi «giữ chỗ».
- Bản này chạy chế độ phát triển: lần đầu mở mỗi trang hơi chậm, mép dưới có thể hiện thanh công cụ nhỏ của Astro. Bản chạy thật không có hai điều đó.

Khi đội làm xong thêm phần mới, chạy lệnh cập nhật ở mục 2. Dữ liệu bạn đã nhập được giữ.

## 7. Dừng, xem, làm lại từ đầu

Gõ trong cửa sổ PowerShell ở thư mục dự án:

| Muốn | Lệnh |
| --- | --- |
| Dừng, giữ dữ liệu | `powershell -ExecutionPolicy Bypass -File deploy\local\nghiem-thu.ps1 dung` |
| Bật lại | lệnh ở mục 2 (đồng thời lên commit mới nhất) |
| Cập nhật lên commit mới nhất | `powershell -ExecutionPolicy Bypass -File scripts\chay-local.ps1 cap-nhat` |
| Khởi động lại khi kẹt, giữ phiên bản | `powershell -ExecutionPolicy Bypass -File scripts\chay-local.ps1 khoi-dong-lai` |
| Xem nhật ký để báo lỗi | `powershell -ExecutionPolicy Bypass -File deploy\local\nghiem-thu.ps1 nhat-ky` |
| Xem đang chạy gì | `powershell -ExecutionPolicy Bypass -File deploy\local\nghiem-thu.ps1 trang-thai` |
| Xoá hết dữ liệu thử | `powershell -ExecutionPolicy Bypass -File deploy\local\nghiem-thu.ps1 xoa` rồi gõ `xoa` để xác nhận |

Làm lại từ đầu: chạy lệnh xoá, rồi chạy lệnh ở mục 2. Hệ thống đang bật sẽ tự chạy lại sau khi khởi động máy và mở Docker Desktop, trừ khi bạn đã dừng; phiên bản không đổi.

Bản mã đang chạy được chép ở `%LOCALAPPDATA%\vyc-local\ma-nguon` (giữ bản đang chạy và bản liền trước). Đừng sửa hay xoá thư mục này khi hệ thống đang chạy.

## 8. Lỗi thường gặp

| Thấy gì | Cách xử lý |
| --- | --- |
| «Không thấy Docker» hoặc «Docker Desktop chưa chạy» | Mở Docker Desktop, chờ **Engine running**, chạy lại |
| «running scripts is disabled on this system» | Dùng đúng lệnh có `-ExecutionPolicy Bypass` ở mục 2 |
| «port is already allocated» hoặc «ports are not available» | Cổng 4321, 8000 hoặc 5432 đang bị chương trình khác dùng (hay gặp: PostgreSQL cài sẵn trên máy). Mở `deploy\local\.env`, thêm dòng như `VYC_DB_PORT=55432` (tương tự `VYC_WEB_PORT`, `VYC_API_PORT`) rồi chạy lại. Đổi `VYC_WEB_PORT` thì địa chỉ web đổi theo |
| Tải lâu, báo hết giờ hoặc lỗi mạng | Kiểm tra mạng rồi chạy lại lệnh; phần đã tải được giữ |
| Trang trắng hoặc lỗi 500 ngay sau khi bật | Chờ một phút, tải lại trang (F5) |
| «Hệ thống đang bận hoặc trả lỗi không đọc được» | Chạy lệnh `khoi-dong-lai` (mục 2) |
| «Không thấy Git» | Cài Git for Windows, mở cửa sổ PowerShell mới rồi chạy lại |
| Đăng nhập được nhưng lưu bị từ chối | Kiểm tra địa chỉ đang là `localhost`, không phải `127.0.0.1` |
| Quên mật khẩu | Mở `deploy\local\.env`; hoặc chạy lại lệnh ở mục 2 để đặt lại theo file |
| Lỗi khác | Chạy `powershell -ExecutionPolicy Bypass -File deploy\local\nghiem-thu.ps1 nhat-ky`, chép toàn bộ kết quả gửi đội, kèm ảnh chụp màn hình |
