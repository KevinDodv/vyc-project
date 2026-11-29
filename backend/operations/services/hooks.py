"""Hàm kiểm mà `catalog` gọi ngược qua hook (BR-21); đăng ký ở `OperationsConfig.ready()`.

Còn lô IN_STOCK hoặc RESERVED thì không ngừng dùng được người bán hay hạng của lô đó. Ngừng
dùng cả nguyên liệu đi qua kiểm tra hạng (`catalog.services.materials`), không có hook riêng.
Hook phụ liệu và sản phẩm chờ bảng ingredient_lot, serial của GĐ2.
"""

from __future__ import annotations

from django.db.models import QuerySet

from operations.models import LotStatus, MaterialLot

HELD_STATUSES = (LotStatus.IN_STOCK, LotStatus.RESERVED)


def _held_lots() -> QuerySet[MaterialLot]:
    return MaterialLot.objects.filter(status__in=HELD_STATUSES)


def supplier_has_stock(supplier_id: int) -> bool:
    return _held_lots().filter(receipt__supplier_id=supplier_id).exists()


def grade_has_stock(grade_id: int) -> bool:
    return _held_lots().filter(grade_id=grade_id).exists()
