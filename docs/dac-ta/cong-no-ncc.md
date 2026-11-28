# Đặc tả công nợ nhà cung cấp – Hệ thống Quế Văn Yên

Trạng thái: **bản nháp, chờ chủ DN duyệt**. Chưa code phần nào cho đến khi duyệt.

Bổ sung cho [Thiết kế chi tiết](../thiet-ke-chi-tiet.md) (gọi tắt là TK), dùng cùng quy ước (mục 1 TK). Căn cứ: lộ trình ghi công nợ nhà cung cấp là đầu ra GĐ1; TK mục 2 ghi báo cáo công nợ chỉ chủ DN xem, nhưng chưa có bảng, API, màn hay quy tắc nào.

Nội dung dưới đây viết theo **phương án BA đề xuất** ở mục 8. Chủ DN chọn khác thì sửa các mục tương ứng trước khi code.

## 1. Phạm vi và ngoài phạm vi

**Trong phạm vi:** công nợ **phải trả cho người bán quế** (gia đình, hộ dân, thương lái trong bảng supplier) phát sinh từ **phiếu nhập quế** (bảng receipt):

- Xem đang nợ ai, bao nhiêu; sổ chi tiết từng người bán.
- Ghi tiền trả: một phần, nhiều lần, gộp nhiều phiếu, ứng trước.
- Thu lại tiền ứng, điều chỉnh tăng giảm nợ, nhập nợ cũ lúc bắt đầu dùng.
- In phiếu chi, xuất CSV danh sách nợ.

**Ngoài phạm vi:**

- **Công nợ khách hàng** (tiền người mua nợ cơ sở từ phiếu xuất).
- Công nợ nơi bán phụ liệu: phiếu nhập phụ liệu không có đơn giá (BR-10).
- Sổ quỹ, số dư tiền mặt hay tài khoản ngân hàng, kế toán, hóa đơn điện tử (TK mục 1).
- Chuyển khoản tự động, đối soát ngân hàng.
- Hạn trả, nhắc nợ, lãi chậm trả.
- Bù trừ nợ giữa hai người bán, gộp hai người bán trùng.

### Thuật ngữ

| Thuật ngữ | Nghĩa | Tên trong code |
| --- | --- | --- |
| Công nợ (số dư) | Tiền cơ sở còn nợ một người bán. Số dương: còn nợ. Số âm: cơ sở đang ứng trước cho người bán | balance |
| Bút toán công nợ | Một lần làm đổi số dư mà không phải phiếu nhập: trả tiền, thu lại tiền ứng, điều chỉnh, số dư đầu kỳ | supplier_debt_entry |
| Phiếu chi | Bút toán trả tiền cho người bán | kind = PAYMENT |
| Phiếu thu lại | Người bán trả lại tiền đã ứng | kind = REFUND |
| Ứng trước | Phần tiền đã đưa nhiều hơn số đang nợ. Không phải loại phiếu riêng | balance < 0 |
| Ngày bắt đầu tính công nợ | Mốc mà từ đó phiếu nhập được tính vào nợ | setting.supplier_debt_start_date |

## 2. Nghiệp vụ

### 2.1 Nợ phát sinh khi nào

- **Lúc lưu phiếu nhập** (receipt.status = SAVED). Phiếu nhập không có bước duyệt. Người bán "Chờ duyệt" cũng phát sinh nợ.
- Số tiền = receipt.total_amount, tính cho receipt.supplier_id, theo ngày receipt.receipt_date.
- Không ai phải bấm thêm gì. Xưởng lập phiếu như cũ.
- Phiếu có tổng 0 đ không làm đổi số dư.

### 2.2 Số dư

```
số dư = Σ phiếu nhập SAVED (từ ngày bắt đầu tính)
      + Σ bút toán làm tăng nợ  (OPENING_DEBT, INCREASE, REFUND)
      − Σ bút toán làm giảm nợ  (OPENING_ADVANCE, DECREASE, PAYMENT)
```

Chỉ tính bút toán status = SAVED. **Số dư không lưu thành cột**, tính khi đọc; vì vậy sửa hay hủy phiếu nhập không bao giờ làm sổ nợ lệch.

### 2.3 Trả tiền

- **Một phần, nhiều lần:** mỗi lần đưa tiền là một phiếu chi.
- **Gộp nhiều phiếu:** một phiếu chi trả cho người bán, không chọn phiếu nhập. Hệ thống tự trừ vào **khoản cũ nhất trước** (BR-34) và hiện mỗi phiếu nhập "Đã trả đủ / Trả một phần / Chưa trả".
- **Ứng trước:** ghi phiếu chi khi đang không nợ, hoặc trả nhiều hơn số nợ. Phần dư tự trừ vào phiếu nhập sau.
- **Trả ngay lúc cân:** chủ DN ghi một phiếu chi (nút "Trả hết nợ" điền sẵn số tiền). Xem câu 2, mục 8.
- **Thu lại tiền ứng:** người bán trả lại tiền thì ghi phiếu thu lại, không quá số đang ứng.

Ví dụ:

| Ngày | Chứng từ | Phát sinh | Số dư |
| --- | --- | --- | --- |
| 01/02 | Đầu kỳ (nợ cũ) | +1.000.000 | 1.000.000 |
| 03/02 | PN-270203-001 | +3.000.000 | 4.000.000 |
| 05/02 | PC-270205-001 | −2.500.000 | 1.500.000 |
| 06/02 | PC-270206-001 (ứng) | −5.000.000 | −3.500.000 (ứng trước) |
| 08/02 | PN-270208-001 | +4.000.000 | 500.000 |

Sau ngày 08/02: đầu kỳ và PN-270203-001 đã trả đủ; PN-270208-001 trả một phần, còn 500.000 đ.

### 2.4 Phiếu nhập bị hủy hoặc sửa

- **Hủy phiếu** (theo BR-05): phiếu CANCELLED không còn tính vào nợ. Phiếu chi đã ghi **giữ nguyên** vì tiền đã đưa thật; nếu số dư thành âm thì đó là tiền ứng, trừ vào lần mua sau hoặc thu lại.
- **Sửa phiếu** (cân, giá, người bán): số dư tính lại theo dữ liệu mới. Đổi người bán thì nợ chuyển sang người bán mới.
- Công nợ **không chặn** việc hủy hay sửa phiếu nhập.
- **Lô đã dùng hoặc đã bán nên không sửa được phiếu** (BR-05) mà cần bớt hay thêm tiền: chủ DN ghi bút toán điều chỉnh, bắt buộc ghi lý do.

### 2.5 Làm tròn tiền

Tiền là VND nguyên, không lẻ. Thành tiền đã làm tròn trên từng dòng phiếu nhập (BR-04), tổng phiếu là tổng các dòng; công nợ **không làm tròn thêm**. Trả chẵn, người bán bỏ phần lẻ: ghi bút toán "Giảm nợ" đúng số lẻ đó.

### 2.6 Bắt đầu dùng

Trước ngày bắt đầu tính, xưởng có thể đã lập phiếu trên hệ thống nhưng trả tiền ngoài sổ. Chủ DN đặt **ngày bắt đầu tính công nợ**, rồi nhập **số dư đầu kỳ** (còn nợ hoặc đang ứng) cho từng người bán có số dư lúc đó, lấy từ sổ tay.

Đã tìm trong tài liệu tham khảo `D:\Sản phẩm quế` (1 docx chiến lược, 1 xlsx dự trù chi phí, 1 PDF công thức): không thấy mô tả cách cơ sở đang ghi nợ người bán. Chủ DN xác nhận lại khi duyệt nếu sổ tay có thông tin mà đặc tả này chưa có.

## 3. Mô hình và bảng dữ liệu

```
supplier ──< receipt                (đã có trong TK mục 4, không đổi)
supplier ──< supplier_debt_entry    (mới)
app_user ──< supplier_debt_entry    (created_by, cancelled_by)
```

Thêm **1 bảng**. **Không thêm, không sửa cột nào của receipt, material_lot hay supplier.** Không có bảng phân bổ và bảng số dư.

```sql
CREATE TABLE supplier_debt_entry ( -- bút toán công nợ người bán (BR-33, BR-36, BR-37)
 id bigserial PRIMARY KEY,
 code text UNIQUE NOT NULL, -- PC-270205-001 (BR-20 bổ sung bên dưới)
 kind text NOT NULL CHECK (kind IN
   ('PAYMENT','REFUND','OPENING_DEBT','OPENING_ADVANCE','INCREASE','DECREASE')),
 supplier_id bigint NOT NULL REFERENCES supplier(id),
 entry_date date NOT NULL,
 amount bigint NOT NULL CHECK (amount > 0), -- luôn dương; chiều tăng/giảm do kind quyết định
 method text CHECK (method IN ('CASH','BANK')), -- chỉ PAYMENT, REFUND
 note text,
 photo_url text, -- ảnh giấy biên nhận, ảnh chuyển khoản
 request_id uuid UNIQUE NOT NULL, -- chống ghi hai lần (BR-33 e)
 status text NOT NULL DEFAULT 'SAVED' CHECK (status IN ('SAVED','CANCELLED')),
 cancel_reason text,
 cancelled_by bigint REFERENCES app_user(id),
 cancelled_at timestamptz,
 created_by bigint NOT NULL REFERENCES app_user(id),
 CHECK ((kind IN ('PAYMENT','REFUND')) = (method IS NOT NULL)),
 CHECK (kind IN ('PAYMENT','REFUND') OR note IS NOT NULL),
 CHECK ((status = 'CANCELLED') = (cancel_reason IS NOT NULL AND cancelled_by IS NOT NULL AND cancelled_at IS NOT NULL))
);
-- Mỗi người bán tối đa một số dư đầu kỳ đang hiệu lực (BR-37):
-- CREATE UNIQUE INDEX ON supplier_debt_entry(supplier_id)
--   WHERE kind IN ('OPENING_DEBT','OPENING_ADVANCE') AND status = 'SAVED'
```

Index: supplier_debt_entry(supplier_id, entry_date), supplier_debt_entry(entry_date); receipt(supplier_id, status) nếu index khóa ngoại sẵn có không đủ cho mục tiêu hiệu năng (TK mục 11).

| Bảng / khóa | Dùng cho | BR |
| --- | --- | --- |
| supplier_debt_entry | Mọi tiền trả, thu lại, điều chỉnh, đầu kỳ | BR-33, BR-36, BR-37, BR-38 |
| receipt (chỉ đọc: supplier_id, receipt_date, total_amount, status, code) | Khoản phát sinh nợ | BR-32, BR-34, BR-35 |
| setting `supplier_debt_start_date` (date hoặc null, mặc định null) | Mốc bắt đầu tính | BR-32, BR-37 |
| code_counter (prefix PC, PT, DC, DK) | Cấp mã | BR-20, BR-33 |
| audit_log | Ghi tạo, hủy | BR-19, BR-36 |

Bổ sung vào bảng mẫu mã BR-20:

| Đối tượng | Mẫu | Đếm lại theo | Ví dụ |
| --- | --- | --- | --- |
| Phiếu chi (PAYMENT) | PC-YYMMDD-NNN | ngày | PC-270205-001 |
| Phiếu thu lại (REFUND) | PT-YYMMDD-NNN | ngày | PT-270207-001 |
| Điều chỉnh (INCREASE, DECREASE) | DC-YYMMDD-NNN | ngày | DC-270209-001 |
| Đầu kỳ (OPENING_*) | DK-YYMMDD-NNN | ngày | DK-270201-001 |

Ngày trong mã là entry_date.

Code: model, service, router nằm trong app operations (`models/debt.py`, `services/debt.py`, `api/debt.py`). Người bán là model Supplier của PH1 (`backend/catalog/models/supplier.py`); phiếu nhập là model của `backend/operations/models/receiving.py`.

## 4. Danh sách API

Dưới /api/v1, cùng quy ước mục 9 TK (dạng lỗi, giao dịch DB, audit_log, phân trang). **Mọi endpoint chỉ OWNER** (BR-39). Không có endpoint công khai.

| Nhóm | Method + path | Quyền | Ghi chú | BR |
| --- | --- | --- | --- | --- |
| Công nợ | GET /supplier-debts?q=&state=owing\|advance\|zero\|all&page= | OWNER | Mỗi dòng: người bán (id, code, name, kind, phone, thôn, status), balance, unpaid_receipt_count, oldest_unpaid_date, last_payment_date. Kèm total_owing, total_advance, start_date. Mặc định state=owing, nợ lớn trước. q tìm không dấu theo tên, mã, SĐT. Tổng tính trên toàn bộ kết quả lọc theo q, không theo trang | BR-32, BR-34 |
| Công nợ | GET /supplier-debts/{supplier_id}?from=&to= | OWNER | balance hiện tại; opening_balance tại from; lines (phiếu nhập và bút toán, kể cả bút toán đã hủy nhưng không cộng) kèm balance_after; closing_balance; open_items (khoản chưa trả đủ: mã, ngày, số tiền, paid_amount, remaining) | BR-32, BR-34, BR-35 |
| Công nợ | GET /supplier-debts/export.csv?q=&state= | OWNER | Cùng bộ lọc với danh sách, không phân trang | BR-32, BR-39 |
| Bút toán | GET /supplier-debt-entries?from=&to=&kind=&supplier_id=&status= | OWNER | Danh sách phiếu chi và bút toán | BR-36 |
| Bút toán | POST /supplier-debts/{supplier_id}/entries | OWNER | Body: {kind, amount, entry_date, method?, note?, photo_url?, request_id}. Trả bút toán, balance mới và warnings:[{code:'ADVANCE_CREATED'}] khi PAYMENT làm số dư âm (không chặn). 400 dữ liệu sai; 409 REFUND_EXCEEDS_ADVANCE, OPENING_EXISTS | BR-33, BR-37, BR-38 |
| Bút toán | POST /supplier-debt-entries/{id}/cancel {reason} | OWNER | 409 ENTRY_ALREADY_CANCELLED. Không có PATCH, không có DELETE | BR-36 |
| In | GET /supplier-debt-entries/{id}/print | OWNER | JSON cho trang in: mã, ngày, người bán, loại, số tiền (số và chữ), hình thức, ghi chú, số dư trước và sau phiếu, trạng thái | BR-33, BR-36 |
| Cấu hình | GET·PATCH /settings (khóa supplier_debt_start_date) | OWNER | Dùng API sẵn có. 409 START_DATE_LOCKED khi còn bút toán SAVED trái với mốc mới. Response cho WORKSHOP không chứa khóa này | BR-37, BR-39 |

## 5. Màn hình dưới /quan-ly

Chỉ OWNER; mục menu "Công nợ người bán" ẩn với WORKSHOP, mở thẳng URL thì ra trang "Không có quyền". Dùng được trên điện thoại (bảng chuyển thành thẻ). Số tiền hiển thị "5.422.500 đ"; số âm không hiện dấu trừ mà hiện nhãn "Đang ứng" kèm số dương.

| Màn | Đường dẫn | BR |
| --- | --- | --- |
| Danh sách nợ theo người bán | /quan-ly/cong-no | BR-32, BR-39 |
| Sổ chi tiết một người bán | /quan-ly/cong-no/{supplier_id} | BR-34, BR-35, BR-36 |
| Ghi phiếu chi và bút toán khác | /quan-ly/cong-no/{supplier_id}/ghi?loai= | BR-33, BR-37, BR-38 |
| Danh sách phiếu chi, bút toán | /quan-ly/cong-no/phieu | BR-36 |
| In phiếu chi, phiếu thu lại | /quan-ly/cong-no/phieu/{id}/in | BR-33, BR-36 |

**Danh sách nợ**

```
Công nợ người bán                                   [Tải CSV]
Đang nợ: 48.200.000 đ        Đang ứng: 10.000.000 đ
Tính từ 01/02/2027
[Tìm tên, mã, SĐT...]   (•) Đang nợ ( ) Đang ứng ( ) Hết nợ ( ) Tất cả
Người bán          Thôn     Số dư             Phiếu chưa trả  Cũ nhất  Trả gần nhất
Nguyễn Văn Hùng    Thôn 3   5.422.500 đ       1               03/02    —
Thương lái B       Châu Quế Đang ứng 10.000.000 đ  0          —        06/02
```

Chưa đặt ngày bắt đầu thì hiện khung vàng "Chưa đặt ngày bắt đầu tính công nợ: mọi phiếu nhập đang được tính là chưa trả" kèm link sang Cài đặt.

**Sổ chi tiết**

```
← Công nợ     Nguyễn Văn Hùng · NCC-CQ-012 · Thôn 3 · 0912 000 111
CÒN NỢ 500.000 đ
[Trả tiền]  [Trả hết nợ]  [Khác ▾: Thu lại tiền ứng | Tăng nợ | Giảm nợ | Số dư đầu kỳ]
Từ [01/02] đến [28/02]                                Đầu kỳ: 0 đ
Ngày   Chứng từ         Nội dung        Tăng        Giảm        Số dư       Trạng thái
01/02  DK-270201-001    Nợ cũ           1.000.000               1.000.000   Đã trả đủ
03/02  PN-270203-001    Phiếu nhập      3.000.000               4.000.000   Đã trả đủ
05/02  PC-270205-001    Tiền mặt                    2.500.000   1.500.000   [In] [Hủy]
06/02  PC-270206-001    Chuyển khoản                5.000.000   Ứng 3.500.000  [In] [Hủy]
08/02  PN-270208-001    Phiếu nhập      4.000.000                 500.000   Còn 500.000
```

Bút toán đã hủy hiện gạch ngang kèm lý do. Bấm mã phiếu nhập mở phiếu nhập.

- "Trả hết nợ" chỉ sáng khi số dư > 0; "Thu lại tiền ứng" chỉ sáng khi số dư < 0; "Số dư đầu kỳ" chỉ hiện khi đã đặt ngày bắt đầu và người bán chưa có đầu kỳ.
- Trang chi tiết người bán (/quan-ly/nguoi-ban/{id}) có thêm nút "Xem công nợ" cho OWNER.

**Ghi phiếu chi**

```
Trả tiền cho Nguyễn Văn Hùng                Đang nợ: 5.422.500 đ
Số tiền *   [5.422.500        ] đ    [Trả hết nợ]
            Năm triệu bốn trăm hai mươi hai nghìn năm trăm đồng
Ngày *      [05/02/2027]
Hình thức * (•) Tiền mặt  ( ) Chuyển khoản
Ghi chú     [                    ]      Ảnh chứng từ [Chọn ảnh]
Sau phiếu này: còn nợ 0 đ
[Lưu và in]  [Lưu]
```

- Số tiền vượt nợ: dòng vàng "Trả dư 4.577.500 đ, ghi thành tiền ứng trước", vẫn lưu được.
- Nút lưu khóa ngay sau khi bấm.
- Hủy phiếu: hộp thoại bắt buộc nhập lý do.
- Form điều chỉnh và đầu kỳ dùng cùng khuôn, không có hình thức, ghi chú bắt buộc. Đầu kỳ chọn "Mình còn nợ" hoặc "Mình đã ứng", ngày cố định bằng ngày bắt đầu.

**Phiếu in:** khổ theo setting in như phiếu nhập (TK mục 11); có số tiền bằng chữ, số dư trước và sau, hai ô ký "Người chi" và "Người nhận". Phiếu đã hủy in kèm chữ "ĐÃ HỦY".

## 6. Quy tắc nghiệp vụ và tiêu chí nghiệm thu

Như mục 10 TK: kiểm ở tầng service, mỗi BR có test đặt tên theo mã. Mã đánh nối tiếp mã lớn nhất đang có trong TK (BR-31, AC-38).

| Mã | Quy tắc |
| --- | --- |
| BR-32 | **Số dư công nợ.** Số dư người bán = Σ total_amount phiếu nhập SAVED + Σ OPENING_DEBT, INCREASE, REFUND − Σ OPENING_ADVANCE, DECREASE, PAYMENT (chỉ bút toán SAVED). Nợ phát sinh ngay khi lưu phiếu, không cần duyệt, không phụ thuộc người bán đã duyệt hay còn dùng. Đã đặt supplier_debt_start_date thì chỉ phiếu có receipt_date ≥ mốc được tính. Số dư không lưu thành cột. |
| BR-33 | **Phiếu chi.** (a) amount > 0. (b) entry_date không sau hôm nay (giờ VN) và không trước ngày bắt đầu tính; được ghi lùi ngày. (c) Một phiếu chi thuộc đúng một người bán, không gắn phiếu nhập; ghi được cho người bán chờ duyệt hoặc ngừng dùng. (d) Trả vượt số nợ được phép, phần dư là ứng trước, trả cảnh báo ADVANCE_CREATED, không chặn. (e) Gửi lại cùng request_id với cùng nội dung trả về bút toán đã tạo, không tạo thêm; cùng request_id khác nội dung thì 409 REQUEST_ID_REUSED. Quy tắc (a), (b), (e) áp cho mọi loại bút toán. |
| BR-34 | **Trừ nợ cũ trước.** Khoản làm tăng nợ (phiếu nhập, OPENING_DEBT, INCREASE, REFUND) xếp theo ngày, rồi created_at, rồi id. Tổng các khoản làm giảm nợ trừ lần lượt từ khoản cũ nhất. Mỗi khoản có trạng thái: Đã trả đủ, Trả một phần (kèm số còn lại), Chưa trả. Tính khi đọc, không lưu. Tổng số còn lại của các khoản = max(số dư, 0). Sổ chi tiết xếp mọi dòng theo cùng thứ tự để tính số dư lũy kế. |
| BR-35 | **Hủy, sửa phiếu nhập.** Công nợ không chặn hủy hay sửa phiếu nhập (quyền và điều kiện vẫn theo BR-05). Phiếu CANCELLED bị loại khỏi nợ; phiếu sửa tính theo giá trị và người bán mới. Không tự hủy hay sửa bút toán nào; số dư âm phát sinh là tiền ứng trước. |
| BR-36 | **Bút toán không sửa, chỉ hủy.** Hủy bắt buộc lý do, không hoàn tác, ghi người và giờ hủy; bút toán đã hủy không hủy lại. Hủy không bị chặn bởi bút toán ghi sau. Không xóa cứng; tạo và hủy ghi audit_log (BR-19). |
| BR-37 | **Thu lại, điều chỉnh, đầu kỳ.** (a) REFUND không vượt số đang ứng tại lúc ghi, không thì 409; kiểm trong giao dịch có SELECT … FOR UPDATE dòng supplier, mọi lần tạo hoặc hủy bút toán đều khóa dòng này. (b) INCREASE, DECREASE, OPENING_* bắt buộc ghi chú; được làm số dư âm. (c) OPENING_* chỉ ghi khi đã đặt ngày bắt đầu, entry_date bằng ngày đó, mỗi người bán tối đa một bút toán đầu kỳ SAVED. (d) Không đổi hoặc xóa ngày bắt đầu nếu còn bút toán SAVED có entry_date trước mốc mới, hoặc còn đầu kỳ SAVED khác mốc mới. |
| BR-38 | **Tiền.** VND nguyên (bigint); số lẻ hoặc số âm gửi lên bị 400. Công nợ không làm tròn thêm so với receipt.total_amount; bỏ tiền lẻ ghi bằng DECREASE. |
| BR-39 | **Quyền xem công nợ.** Mọi API, màn hình, CSV và phiếu in công nợ chỉ OWNER; WORKSHOP bị 403. Response WORKSHOP đang dùng (người bán, phiếu nhập, in phiếu nhập, tồn kho, settings) không có trường số dư, đã trả hay còn nợ. API công khai không bao giờ trả dữ liệu công nợ (BR-17). |

| ID | GĐ | Given (cho trước) | When (khi) | Then (thì) | BR |
| --- | --- | --- | --- | --- | --- |
| AC-39 | 1 | Người bán A chưa có phiếu nào, chờ duyệt | Xưởng lập phiếu nhập 5.422.500 đ | Danh sách nợ của OWNER có A, số dư 5.422.500 đ, 1 phiếu "Chưa trả"; không ai phải thao tác thêm | BR-32 |
| AC-40 | 1 | A nợ 5.422.500 đ (một phiếu) | OWNER ghi phiếu chi 2.000.000 đ, rồi 3.422.500 đ | Sau lần 1: còn 3.422.500 đ, phiếu "Trả một phần". Sau lần 2: số dư 0, phiếu "Đã trả đủ", A không còn trong bộ lọc "Đang nợ"; 2 mã PC khác nhau | BR-33, BR-34 |
| AC-41 | 1 | A có phiếu P1 3.000.000 đ (ngày 1) và P2 4.000.000 đ (ngày 2) | Ghi một phiếu chi 5.000.000 đ | P1 "Đã trả đủ"; P2 đã trả 2.000.000 đ, còn 2.000.000 đ; số dư 2.000.000 đ | BR-34 |
| AC-42 | 1 | A số dư 0 | Ghi phiếu chi 10.000.000 đ, sau đó xưởng lập phiếu nhập 5.422.500 đ | Lưu được kèm cảnh báo ADVANCE_CREATED; hiện "Đang ứng 10.000.000 đ"; sau phiếu nhập: phiếu "Đã trả đủ", đang ứng 4.577.500 đ | BR-32, BR-33, BR-34 |
| AC-43 | 1 | Phiếu P 5.422.500 đ lập hôm nay, đã trả đủ bằng phiếu chi C | Người lập (WORKSHOP) hủy P | Hủy được; C giữ nguyên SAVED; A đang ứng 5.422.500 đ | BR-35, BR-05 |
| AC-44 | 1 | A chỉ có phiếu P 1.000.000 đ, mọi lô còn trong kho, đã trả 1.000.000 đ | OWNER sửa số cân của P, tổng thành 1.200.000 đ | Số dư A là 200.000 đ, P "Trả một phần, còn 200.000 đ"; phiếu chi không đổi | BR-35, BR-05 |
| AC-45 | 1 | A nợ 0 sau khi trả đủ bằng phiếu chi C | (a) Hủy C không lý do; (b) hủy C có lý do; (c) hủy C lần nữa | (a) 400; (b) số dư trở lại số trước C, C hiện gạch ngang kèm lý do, audit_log có CANCEL; (c) 409 | BR-36 |
| AC-46 | 1 | A đang ứng 2.000.000 đ | (a) Thu lại 2.500.000 đ; (b) thu lại 2.000.000 đ | (a) 409 REFUND_EXCEEDS_ADVANCE, không tạo gì; (b) tạo phiếu PT, số dư 0 | BR-37 |
| AC-47 | 1 | Phiếu 1.000.000 đ ngày 31/01/2027; phiếu 3.000.000 đ ngày 03/02/2027 | Đặt ngày bắt đầu 01/02/2027, nhập đầu kỳ "còn nợ" 1.500.000 đ, rồi nhập đầu kỳ lần nữa, rồi đổi mốc sang 05/02/2027 | Số dư 4.500.000 đ (phiếu 31/01 không tính); đầu kỳ lần hai 409 OPENING_EXISTS; đổi mốc 409 START_DATE_LOCKED | BR-32, BR-37 |
| AC-48 | 1 | A nợ 5.422.500 đ | Trả 5.420.000 đ, rồi ghi "Giảm nợ" 2.500 đ (a) không ghi chú, (b) có ghi chú | (a) 400; (b) số dư 0, phiếu nhập "Đã trả đủ", total_amount phiếu nhập không đổi | BR-37, BR-38 |
| AC-49 | 1 | Đã đặt ngày bắt đầu | Gửi phiếu chi: amount 0; amount 1000,5; ngày mai; ngày trước mốc | Cả bốn 400, không tạo bút toán, không tốn số mã | BR-33, BR-38 |
| AC-50 | 1 | Form phiếu chi đang mở | Gửi hai request cùng request_id (bấm đúp, kể cả song song) | Chỉ một bút toán, số dư giảm một lần | BR-33 |
| AC-51 | 1 | Đã có dữ liệu công nợ | WORKSHOP gọi từng API công nợ, mở /quan-ly/cong-no, xem phiếu nhập của mình, GET /settings; khách gọi API công khai | Mọi API công nợ 403; trang ra "Không có quyền"; menu không có mục; không response nào của xưởng hay công khai chứa trường công nợ | BR-39 |
| AC-52 | 1 | Sổ của A như ví dụ mục 2.3 | Xem từ 05/02 đến 08/02; tải CSV danh sách nợ | Đầu kỳ 4.000.000 đ, cuối kỳ 500.000 đ, số dư từng dòng đúng như ví dụ; CSV có dòng A số dư 500.000, mở bằng Excel không lỗi dấu tiếng Việt | BR-32, BR-34 |

Test: test_br32…test_br39 ở `backend/operations/tests/`; AC-39 đến AC-52 là test tích hợp ở `backend/tests/integration/`; mọi route mới phải khai trong test ma trận vai. Thêm luồng "ghi và hủy phiếu chi" vào danh sách luồng tích hợp (TK mục 11).

## 7. Ảnh hưởng tới task đang chạy

**Kết luận: với phương án đề xuất, không task đang chạy nào phải sửa.** Công nợ chỉ đọc receipt.

| Task | Ảnh hưởng |
| --- | --- |
| #110 B1 bảng + migration | Không đổi. Bảng supplier_debt_entry đi migration riêng, sau khi các task thêm migration operations của đợt này xong (mỗi app mỗi lúc một task thêm migration) |
| #111 B2 phiếu nhập | Không đổi. Công nợ dựa trên những điều TK đã yêu cầu: total_amount = Σ amount của các dòng và cập nhật khi sửa phiếu; hủy phiếu đặt status = CANCELLED; receipt_date, supplier_id đúng. Không thêm cột, không đổi body API |
| #114 B5 sinh OpenAPI | Không đổi. API công nợ sinh lại ở task gom riêng của phần công nợ |
| #115 F0 menu, phần dùng chung | Không đổi. Mục menu "Công nợ người bán" thêm sau (menu.ts mỗi lúc một task giữ). Phần in và đọc số của F0 dùng lại; hàm đọc tiền thành chữ chưa nằm trong phạm vi F0, làm ở task công nợ |
| #116 F1a lập, sửa phiếu nhập | Không đổi |
| #117 F1b danh sách, hủy, in phiếu nhập | Không đổi. Cột trạng thái thanh toán trên danh sách phiếu không làm ở đợt này |

**Nếu chủ DN chọn khác đề xuất** (tính sau, không bắt task đang chạy sửa theo):

- Câu 1 phương án B: thêm bảng supplier_payment_allocation (entry_id, receipt_id, amount). Hủy hoặc sửa phiếu nhập (B2) phải gỡ hoặc kiểm phân bổ; F1b cần hiện phiếu đã được trả.
- Câu 2 phương án B: body POST /receipts thêm `paid_amount?` và `paid_method?` (B2), màn lập phiếu thêm ô "Đã trả" (F1a), phiếu in thêm "Đã trả / Còn lại" (F1b). Bút toán cần thêm cột receipt_id (nullable) để hủy phiếu biết phiếu chi đi kèm. Phải quyết thêm quyền của xưởng.

**Khi code công nợ** (sau khi duyệt) còn đụng: `core/codes.py` (4 hàm mã), `config/api.py` (router), `catalog/services/settings.py` và schema settings (khóa mới), trang người bán (nút "Xem công nợ"). Duyệt xong cần cập nhật TK mục 3, 4, 9, 10, 11, 12.

## 8. Câu cần chủ DN quyết

| # | Câu hỏi | Phương án | BA đề xuất |
| --- | --- | --- | --- |
| 1 | Theo dõi nợ kiểu nào? | **A.** Theo tổng nợ mỗi người bán, tiền trả tự trừ vào phiếu cũ nhất. **B.** Mỗi lần trả phải chọn trả cho phiếu nào | **A.** Ít thao tác, trả gộp và ứng trước tự khớp, hủy phiếu không làm lệch sổ. Đổi lại: không đánh dấu được "tiền này trả riêng cho phiếu mới" khi phiếu cũ còn nợ |
| 2 | Trả tiền ngay lúc cân ghi ở đâu? | **A.** Chủ DN ghi phiếu chi ở màn công nợ. **B.** Thêm ô "Đã trả" ngay trên phiếu nhập | **A** nếu người trả tiền là chủ DN và trả theo đợt. Nếu ngày nào xưởng cũng trả tiền mặt tại chỗ thì nên chọn **B**, làm sau khi phần phiếu nhập xong |
| 3 | Ai được xem nợ và ghi phiếu chi? | **A.** Chỉ chủ DN. **B.** Xưởng ghi được phiếu chi nhưng không xem tổng nợ | **A**, đúng TK mục 2 và tiền chỉ một người ghi. Chọn 2B thì cần chọn 3B |
| 4 | Nợ cũ lúc bắt đầu dùng xử lý sao? | **A.** Đặt ngày bắt đầu và nhập một số dư đầu kỳ cho mỗi người bán. **B.** Nhập lại từng phiếu nhập và phiếu chi cũ. **C.** Không đưa nợ cũ vào, trả hết ngoài sổ | **A** |
| 5 | Có in phiếu chi cho người bán ký nhận không? | **A.** Có, khổ như phiếu nhập. **B.** Không in, chỉ lưu trên máy và ảnh chứng từ | **A**, người bán có giấy đối chiếu |

### Đã tự quyết

Chi tiết nhỏ BA chọn, chủ DN muốn khác thì nói:

- Nợ phát sinh khi lưu phiếu, vì phiếu nhập không có bước duyệt.
- Trả vượt nợ được phép, chỉ cảnh báo; người bán ngừng dùng hoặc chờ duyệt vẫn trả được.
- Công nợ không chặn hủy phiếu nhập, không chặn ngừng dùng người bán (BR-21 giữ nguyên); danh sách nợ vẫn hiện người bán đã ngừng dùng nếu số dư khác 0.
- Bút toán sai thì hủy rồi ghi lại, không sửa (giống phiếu xuất, BR-06).
- Hình thức trả: tiền mặt hoặc chuyển khoản, chỉ để ghi nhớ, không tính số dư quỹ.
- Không đặt hạn trả, không nhắc nợ.
- Xuất CSV danh sách nợ theo quy ước báo cáo của TK mục 9. Chưa in bảng đối chiếu công nợ.
- Chưa thêm ô "đang nợ" ở trang chủ chủ DN.
