"""Schema vào/ra của `/api/v1/receipts` và `/api/v1/material-lots` (TK mục 6.2, 9).

Ẩn giá với WORKSHOP (backend.md 4.3): schema xưởng là lớp cha, không có trường giá; schema
`...OwnerOut` kế thừa và thêm `unit_price`, `amount`, `total_amount`. Số cân vào, ra là chuỗi
thập phân.
"""

from __future__ import annotations

from datetime import date, datetime
from decimal import Decimal
from typing import Annotated, Any, ClassVar

from ninja import Schema
from pydantic import Field, model_validator

from catalog.services.prices import MAX_PRICE

MAX_LINES = 100
MAX_ID = 2**63 - 1

Id = Annotated[int, Field(ge=1, le=MAX_ID)]
WeightKg = Annotated[Decimal, Field(gt=0, max_digits=10, decimal_places=2)]
UnitPrice = Annotated[int, Field(ge=0, le=MAX_PRICE)]
Note = Annotated[str, Field(max_length=1000)]
Reason = Annotated[str, Field(max_length=500)]


# ----------------------------------------------------------------------------- vào


class ReceiptLineIn(Schema):
    material_id: Id
    grade_id: Id
    weight_kg: WeightKg
    unit_price: UnitPrice | None = None  # bỏ trống: lấy giá bảng (BR-04)


class ReceiptIn(Schema):
    supplier_id: Id
    plot_id: Id | None = None  # bắt buộc khi người bán có từ 2 đồi
    note: Note | None = None
    lines: list[ReceiptLineIn] = Field(min_length=1, max_length=MAX_LINES)


class ReceiptLinePatch(ReceiptLineIn):
    id: Id | None = None  # id lô đang có; bỏ trống là dòng mới


class ReceiptPatch(Schema):
    """Chỉ đổi trường có trong body. `lines` là toàn bộ dòng còn lại: lô không được gửi bị huỷ.

    Dòng cũ không gửi `unit_price` thì giữ giá cũ (đổi hạng thì lấy giá bảng của ngày phiếu).
    """

    note: Note | None = None  # gửi null là xoá ghi chú
    plot_id: Id | None = None
    lines: list[ReceiptLinePatch] | None = Field(None, min_length=1, max_length=MAX_LINES)
    reason: Reason | None = None  # bắt buộc khi phiếu đã qua ngày lập
    _NOT_NULL: ClassVar[frozenset[str]] = frozenset({"plot_id", "lines"})

    @model_validator(mode="after")
    def _reject_null_for_required(self) -> ReceiptPatch:
        for name in self._NOT_NULL & self.model_fields_set:
            if getattr(self, name) is None:
                raise ValueError(f"{name} không được để trống")
        return self

    def note_fields(self) -> dict[str, Any]:
        return {"note": self.note} if "note" in self.model_fields_set else {}


class ReceiptCancelIn(Schema):
    reason: Reason | None = None  # bắt buộc khi phiếu đã qua ngày lập


# ----------------------------------------------------------------------------- ra: phiếu


class ReceiptLineOut(Schema):
    """Một dòng phiếu = một lô."""

    id: int  # id lô, gửi lại trong PATCH
    code: str
    line_no: int
    material_id: int
    material_name: str
    grade_id: int
    grade_name: str
    weight_kg: Decimal
    plot_id: int | None
    stream: str
    status: str


class ReceiptLineOwnerOut(ReceiptLineOut):
    unit_price: int
    amount: int


class ReceiptOut(Schema):
    id: int
    code: str
    receipt_date: date
    supplier_id: int
    supplier_code: str
    supplier_name: str
    supplier_area_name: str
    plot_id: int | None
    plot_code: str | None
    total_kg: Decimal
    note: str | None
    status: str
    cancel_reason: str | None
    created_by_id: int
    created_by_name: str
    created_at: datetime
    updated_at: datetime
    # Gồm cả lô CANCELLED (dòng đã bỏ khi sửa, hoặc phiếu đã huỷ).
    lines: list[ReceiptLineOut]


class ReceiptOwnerOut(ReceiptOut):
    total_amount: int
    lines: list[ReceiptLineOwnerOut]  # type: ignore[assignment]


class WarningOut(Schema):
    """Cảnh báo không chặn, ví dụ `PRICE_DEVIATION` (BR-04)."""

    code: str
    message: str
    line_no: int


class ReceiptSavedOut(ReceiptOut):
    warnings: list[WarningOut]


class ReceiptSavedOwnerOut(ReceiptOwnerOut):
    warnings: list[WarningOut]


class LotLabelOut(Schema):
    """Tem lô (TK 6.2): QR chứa `code`; `stream = GENERAL` thì in đậm «CHUNG». Không có giá."""

    code: str
    material_name: str
    grade_name: str
    weight_kg: Decimal
    receipt_date: date
    supplier_name: str
    stream: str


class ReceiptPrintOut(Schema):
    """Một phiếu nhập và một tem cho mỗi dòng. `receipt.lines` chỉ gồm lô còn hiệu lực."""

    receipt: ReceiptOut
    labels: list[LotLabelOut]


class ReceiptPrintOwnerOut(ReceiptPrintOut):
    receipt: ReceiptOwnerOut


# ----------------------------------------------------------------------------- ra: lô


class MaterialLotOut(Schema):
    id: int
    code: str
    receipt_id: int
    receipt_code: str
    receipt_date: date
    supplier_id: int
    supplier_name: str
    material_id: int
    material_name: str
    grade_id: int
    grade_name: str
    weight_kg: Decimal
    plot_id: int | None
    stream: str
    status: str


class MaterialLotOwnerOut(MaterialLotOut):
    unit_price: int
    amount: int
