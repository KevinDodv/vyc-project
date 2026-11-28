"""Schema vào/ra của `/api/v1/inventory` và `/api/v1/stocktakes` (TK mục 6.5, 9).

Ẩn giá với WORKSHOP (backend.md 4.3): schema xưởng là lớp cha, không có trường giá; schema
`...OwnerOut` kế thừa và thêm `total_amount` (tiền mua). Số cân ra là chuỗi thập phân.
"""

from __future__ import annotations

from datetime import date
from decimal import Decimal
from typing import Annotated, Literal

from ninja import Schema
from pydantic import Field

MAX_SCANNED = 5000

ScannedCode = Annotated[str, Field(max_length=100)]


# ----------------------------------------------------------------------------- tồn kho


class StockCellOut(Schema):
    """Tồn của một luồng: lô IN_STOCK, kg theo cân lúc mua. Ô trống: 0 lô, ngày null."""

    lot_count: int
    weight_kg: Decimal
    oldest_receipt_date: date | None


class StockCellOwnerOut(StockCellOut):
    total_amount: int


class StockRowOut(Schema):
    """Một nguyên liệu và một hạng. Số ở cấp dòng là cả hai luồng."""

    material_id: int
    material_name: str
    grade_id: int
    grade_name: str
    lot_count: int
    weight_kg: Decimal
    oldest_receipt_date: date | None
    controlled: StockCellOut
    general: StockCellOut


class StockRowOwnerOut(StockRowOut):
    total_amount: int
    controlled: StockCellOwnerOut
    general: StockCellOwnerOut


class ReservedOut(Schema):
    """Lô đang nằm trong lệnh sản xuất (GĐ2), không tính vào `rows`."""

    lot_count: int
    weight_kg: Decimal


class MaterialStockOut(Schema):
    rows: list[StockRowOut]
    reserved: ReservedOut


class MaterialStockOwnerOut(MaterialStockOut):
    rows: list[StockRowOwnerOut]  # type: ignore[assignment]


# ----------------------------------------------------------------------------- kiểm kê


class StocktakeIn(Schema):
    scanned_codes: list[ScannedCode] = Field(max_length=MAX_SCANNED)


class MissingLotOut(Schema):
    code: str
    material: str
    grade: str
    weight_kg: Decimal


class UnexpectedOut(Schema):
    """`reason`: NOT_FOUND là mã không tồn tại; còn lại là trạng thái của lô không còn trong kho."""

    code: str
    reason: Literal["NOT_FOUND", "RESERVED", "USED", "SOLD", "CANCELLED"]


class StocktakeOut(Schema):
    matched: list[str]
    missing: list[MissingLotOut]
    unexpected: list[UnexpectedOut]
