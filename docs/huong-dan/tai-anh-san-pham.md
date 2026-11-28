# Tải ảnh sản phẩm

Dành cho chủ doanh nghiệp. Chỉ tài khoản chủ tải được ảnh.

## Các bước

1. Vào **Quản lý → Sản phẩm**. Bấm vào sản phẩm cần sửa, hoặc **+ Thêm sản phẩm**.
2. Chọn tab **Website**, tới mục **Ảnh sản phẩm**.
3. Ở **Tải ảnh lên**, chọn một hoặc nhiều ảnh. Chờ tới khi hiện «Đã tải ảnh lên»; trong lúc tải nút **Lưu** bị khóa.
4. Nhập **Mô tả ảnh (alt)** cho từng ảnh.
5. Sắp thứ tự bằng nút **↑** **↓**. Bỏ ảnh bằng **Gỡ ảnh**.
6. Bấm **Lưu**. Chưa bấm Lưu thì sản phẩm chưa đổi gì.

Ảnh chỉ hiện trên website khi sản phẩm ở trạng thái **Đã đăng** (ô **Trạng thái**, có ở màn sửa sản phẩm).

## Chọn ảnh

| Mục | Giới hạn |
| --- | --- |
| Loại file | JPEG, PNG, WebP. Chưa nhận HEIC |
| Số ảnh | Tối đa 20 ảnh mỗi sản phẩm |
| Dung lượng | Tối đa 10 MB (10 MiB) mỗi ảnh |
| Số điểm ảnh | Tối đa 40 triệu (ngang × dọc), ví dụ 8000 × 5000 |
| Ảnh dài, hẹp | Sau khi thu về bề ngang tối đa 1440 px, chiều cao không quá 10.000 px |

- Nên dùng ảnh ngang ít nhất 1440 px. Ảnh nhỏ hơn vẫn tải được nhưng có thể bị mờ trên màn hình lớn.
- Ảnh iPhone đuôi `.heic`: đổi sang JPEG trước khi tải. Để máy chụp ra JPEG, vào **Cài đặt → Camera → Định dạng → Tương thích nhất**.
- Hệ thống tự xoay ảnh đúng chiều, xóa thông tin đi kèm ảnh (kể cả vị trí chụp) và tạo các cỡ ảnh cho điện thoại, máy tính.
- Ảnh tải lên là ảnh công khai: ai có đường dẫn đều xem được, kể cả khi chưa bấm Lưu hoặc đã gỡ ảnh khỏi sản phẩm. Không tải chứng từ, giấy tờ, phiếu kiểm nghiệm vào đây.

## Thứ tự ảnh

Ảnh đứng đầu là ảnh đại diện: hiện ở danh sách sản phẩm trên website, hiện đầu tiên ở trang sản phẩm và dùng khi chia sẻ đường dẫn lên mạng xã hội. Ảnh chia sẻ bị cắt giữa theo khung ngang 1200 × 630, nên đặt sản phẩm ở giữa ảnh. Đổi thứ tự xong nhớ bấm **Lưu**.

## Viết mô tả ảnh (alt)

Alt là câu mô tả bằng chữ của ảnh. Người khiếm thị nghe câu này qua phần mềm đọc màn hình, công cụ tìm kiếm dùng nó để hiểu ảnh, và nó hiện thay khi ảnh không tải được. Bắt buộc có, tối đa 200 ký tự.

- Tả đúng cái đang thấy: sản phẩm gì, quy cách, góc chụp hoặc cảnh.
- Mỗi ảnh một mô tả riêng.
- Không nhồi từ khóa, không cần mở đầu bằng «Ảnh…».

| Nên | Không nên |
| --- | --- |
| Chai tinh dầu quế Văn Yên 10 ml cạnh thanh quế khô | ảnh 1 |
| Nhãn sau chai tinh dầu quế 10 ml, thấy rõ cách dùng | tinh dầu quế, mua tinh dầu quế, quế giá rẻ |

## Lỗi thường gặp

Lỗi lúc tải hiện dưới ô **Tải ảnh lên**, mở đầu bằng tên file. Một ảnh lỗi không làm dừng các ảnh còn lại. Cột «Mã» là mã lỗi của hệ thống, dùng khi báo cho người hỗ trợ; màn hình chỉ hiện câu báo.

| Câu báo | Mã | Cách xử lý |
| --- | --- | --- |
| Chỉ nhận ảnh JPEG, PNG hoặc WebP | (chặn ngay trên trình duyệt) | Đổi ảnh sang một trong ba loại này |
| File không phải ảnh JPEG, PNG, WebP hoặc đã hỏng | `IMAGE_INVALID` | Mở thử ảnh trên máy; xuất lại thành JPEG rồi tải lại. Đổi đuôi tên file không có tác dụng |
| Ảnh quá 10 MB, hãy giảm dung lượng rồi tải lại | `IMAGE_TOO_LARGE` (hoặc chặn trên trình duyệt) | Nén hoặc thu nhỏ ảnh |
| Ảnh quá 40 triệu điểm ảnh, hãy thu nhỏ rồi tải lại | `IMAGE_TOO_LARGE` | Giảm kích thước ảnh, ví dụ còn ngang 3000 px |
| Ảnh quá dài so với bề ngang, hãy cắt bớt rồi tải lại | `IMAGE_TOO_LARGE` | Cắt ngắn chiều dọc |
| Mỗi sản phẩm tối đa 20 ảnh, hãy gỡ bớt rồi tải thêm | | Gỡ bớt ảnh |
| Ảnh này đã có trong danh sách | | File này đã được thêm, không cần tải lại |
| Bạn chưa đăng nhập | `UNAUTHENTICATED` | Đăng nhập lại ở thẻ khác rồi tải lại ảnh |
| Không kết nối được máy chủ, bạn thử lại sau ít phút | | Kiểm tra mạng rồi thử lại |
| Hệ thống gặp lỗi, vui lòng thử lại sau; hoặc Hệ thống đang bận hoặc trả lỗi không đọc được… | | Thử lại sau ít phút; vẫn lỗi thì báo người hỗ trợ |

Khi bấm **Lưu**, nếu hiện «Ảnh 2: bắt buộc có mô tả (alt)» thì nhập mô tả cho ảnh được nêu số rồi lưu lại.
