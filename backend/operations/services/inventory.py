"""Service tồn kho nguyên liệu và kiểm kê (TK mục 6.5, 9; AC-07). Chỉ đọc: không khoá, không audit.

- Tồn kho và kiểm kê chỉ tính lô IN_STOCK; kg theo cân lúc mua (`material_lot.weight_kg`).
- Bảng tồn gồm mọi hạng đang dùng (kể cả ô trống) và hạng đã ngừng nhưng còn lô trong kho.
- Lô RESERVED (đã vào lệnh sản xuất, GĐ2) đếm riêng, không nằm trong bảng và không chờ quét.
"""

from __future__ import annotations

import datetime
from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from decimal import Decimal

from django.db.models import Count, Min, Q, Sum

from catalog.models import ActiveStatus, Grade, SupplierStream
from operations.models import LotStatus, MaterialLot

# Mã quét không có lô nào. Mã có lô nhưng ngoài kho thì lý do là trạng thái của lô.
NOT_FOUND = "NOT_FOUND"
ZERO_KG = Decimal("0.00")


@dataclass(frozen=True)
class StockTotal:
    lot_count: int = 0
    weight_kg: Decimal = ZERO_KG
    total_amount: int = 0  # tiền mua, VND
    oldest_receipt_date: datetime.date | None = None


@dataclass(frozen=True)
class StockRow:
    """Một nguyên liệu và một hạng; `total` là cả hai luồng."""

    grade: Grade
    controlled: StockTotal
    general: StockTotal
    total: StockTotal


@dataclass(frozen=True)
class MaterialStock:
    rows: list[StockRow]
    reserved: StockTotal


@dataclass(frozen=True)
class Unexpected:
    code: str
    reason: str


@dataclass(frozen=True)
class StocktakeResult:
    matched: list[str]
    missing: list[MaterialLot]
    unexpected: list[Unexpected]


def _combine(parts: Iterable[StockTotal]) -> StockTotal:
    items = list(parts)
    return StockTotal(
        lot_count=sum(item.lot_count for item in items),
        weight_kg=sum((item.weight_kg for item in items), ZERO_KG),
        total_amount=sum(item.total_amount for item in items),
        oldest_receipt_date=min(
            (item.oldest_receipt_date for item in items if item.oldest_receipt_date),
            default=None,
        ),
    )


def _totals_by_cell() -> dict[tuple[str, int, str], StockTotal]:
    """Khoá (trạng thái, hạng, luồng). Một câu truy vấn nên bảng và dòng RESERVED khớp nhau."""
    groups = (
        MaterialLot.objects.filter(status__in=[LotStatus.IN_STOCK, LotStatus.RESERVED])
        .values("status", "grade_id", "stream")
        .annotate(
            lot_count=Count("pk"),
            kg=Sum("weight_kg"),
            money=Sum("amount"),
            oldest=Min("receipt__receipt_date"),
        )
    )
    return {
        (g["status"], g["grade_id"], g["stream"]): StockTotal(
            lot_count=g["lot_count"],
            weight_kg=g["kg"],
            total_amount=int(g["money"]),
            oldest_receipt_date=g["oldest"],
        )
        for g in groups
    }


def material_stock() -> MaterialStock:
    totals = _totals_by_cell()
    stocked = {grade_id for status, grade_id, _ in totals if status == LotStatus.IN_STOCK}
    active = Q(status=ActiveStatus.ACTIVE, material__status=ActiveStatus.ACTIVE)
    grades = (
        Grade.objects.select_related("material")
        .filter(active | Q(pk__in=stocked))
        .order_by("material__sort_order", "material_id", "rank")
    )
    rows = []
    for grade in grades:
        controlled, general = (
            totals.get((LotStatus.IN_STOCK, grade.pk, stream), StockTotal())
            for stream in (SupplierStream.CONTROLLED, SupplierStream.GENERAL)
        )
        rows.append(StockRow(grade, controlled, general, _combine([controlled, general])))
    reserved = _combine(
        total for (status, _, _), total in totals.items() if status == LotStatus.RESERVED
    )
    return MaterialStock(rows=rows, reserved=reserved)


def normalize_code(raw: str) -> str:
    """Bỏ mọi khoảng trắng, đổi sang chữ hoa. Ký tự NUL bỏ luôn vì Postgres không nhận."""
    return "".join(raw.replace("\x00", "").split()).upper()


def stocktake(scanned_codes: Sequence[str]) -> StocktakeResult:
    """So mã đã quét với lô IN_STOCK. Mã trùng tính một lần, mã rỗng bỏ qua.

    `matched`, `unexpected` theo thứ tự quét; `missing` theo mã lô.
    """
    scanned = list(dict.fromkeys(filter(None, map(normalize_code, scanned_codes))))
    # Một câu truy vấn: trạng thái lô không đổi giữa lúc tính thiếu và tính thừa.
    lots = {
        lot.code: lot
        for lot in MaterialLot.objects.select_related("material", "grade")
        .filter(Q(status=LotStatus.IN_STOCK) | Q(code__in=scanned))
        .order_by("code")
    }
    expected = {code for code, lot in lots.items() if lot.status == LotStatus.IN_STOCK}
    seen = set(scanned)
    return StocktakeResult(
        matched=[code for code in scanned if code in expected],
        missing=[lot for code, lot in lots.items() if code in expected and code not in seen],
        unexpected=[
            Unexpected(code, lots[code].status if code in lots else NOT_FOUND)
            for code in scanned
            if code not in expected
        ],
    )
