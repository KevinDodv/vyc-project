"""Schema vào/ra của `/api/v1/issues` (TK mục 6.3, 9). GĐ1 chỉ có quế khô.

Ẩn giá với WORKSHOP (backend.md 4.3): schema xưởng là lớp cha, không có đơn giá, thành tiền,
tổng tiền, và cũng không có tỷ lệ cân bán / cân mua; schema `...OwnerOut` thêm các trường đó.
Số cân và tỷ lệ vào, ra là chuỗi thập phân.
"""

from __future__ import annotations

from datetime import date, datetime
from decimal import Decimal
from typing import Annotated, Literal

from ninja import Schema
from pydantic import Field

from catalog.services.prices import MAX_PRICE

MAX_LINES = 100
MAX_LOTS_PER_LINE = 500
MAX_ID = 2**63 - 1

Id = Annotated[int, Field(ge=1, le=MAX_ID)]
WeightKg = Annotated[Decimal, Field(gt=0, max_digits=10, decimal_places=2)]
UnitPrice = Annotated[int, Field(ge=0, le=MAX_PRICE)]
LotCode = Annotated[str, Field(max_length=32)]
Kind = Literal["DRY_CINNAMON", "PRODUCT"]
Channel = Literal[
    "DIRECT",
    "WEBSITE",
    "SHOPEE",
    "TIKTOK",
    "LAZADA",
    "FACEBOOK_ZALO",
    "AGENT",
    "CORPORATE",
    "EXPORTER",
    "OTHER",
]


# ----------------------------------------------------------------------------- vào


class IssueLineIn(Schema):
    material_id: Id
    grade_id: Id  # loại bán
    weight_kg: WeightKg  # số cân lúc bán
    unit_price: UnitPrice | None = None  # bỏ trống: giá bán trong bảng giá
    lot_codes: list[LotCode] = Field(max_length=MAX_LOTS_PER_LINE)


class IssueIn(Schema):
    kind: Kind
    customer_id: Id
    channel: Channel | None = None  # bỏ trống: theo kiểu khách
    # Để trống được ở tầng schema để `kind = PRODUCT` nhận đúng câu «chưa hỗ trợ» của service.
    lines: list[IssueLineIn] = Field(default_factory=list, max_length=MAX_LINES)


class IssueCancelIn(Schema):
    reason: Annotated[str, Field(max_length=500)] | None = None  # bắt buộc khi đã qua ngày lập


# ----------------------------------------------------------------------------- ra


class IssueLotOut(Schema):
    """Lô đã xuất của một dòng; `weight_kg` là cân lúc mua."""

    id: int
    code: str
    grade_id: int
    grade_rank: int
    grade_name: str
    graded_from: int | None  # bậc lúc mua khi khác loại bán: màn hiện «mua là loại N»
    weight_kg: Decimal
    stream: str


class IssueLineOut(Schema):
    id: int
    line_no: int
    material_id: int
    material_name: str
    grade_id: int
    grade_rank: int
    grade_name: str
    weight_kg: Decimal
    lots: list[IssueLotOut]  # rỗng khi phiếu đã huỷ (lô đã về kho)


class IssueLineOwnerOut(IssueLineOut):
    unit_price: int
    amount: int
    bought_weight_kg: Decimal | None  # tổng cân mua của các lô; None khi phiếu đã huỷ
    sell_ratio_pct: Decimal | None  # cân bán / cân mua, vd "94.4"


class IssueOut(Schema):
    id: int
    code: str
    issue_date: date
    kind: str
    customer_id: int
    customer_code: str
    customer_name: str
    customer_phone: str | None
    customer_address: str | None
    channel: str
    total_kg: Decimal
    status: str
    cancel_reason: str | None
    created_by_id: int
    created_by_name: str
    created_at: datetime
    updated_at: datetime
    lines: list[IssueLineOut]


class IssueOwnerOut(IssueOut):
    total_amount: int
    lines: list[IssueLineOwnerOut]  # type: ignore[assignment]


class IssuePrintOut(Schema):
    issue: IssueOut


class IssuePrintOwnerOut(IssuePrintOut):
    issue: IssueOwnerOut
