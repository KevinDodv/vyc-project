"""Router `/api/v1/inventory` và `/api/v1/stocktakes` (TK mục 6.5, 9): cả hai vai, chỉ đọc.

Xưởng không thấy giá. Tồn phụ liệu và thành phẩm làm ở GĐ2.
"""

from __future__ import annotations

from dataclasses import asdict
from typing import Any, cast

from django.http import HttpRequest
from ninja import Router, Schema

from accounts.models import User
from core.permissions import ANY_STAFF, pick_out
from operations.api.schemas.inventory import (
    MaterialStockOut,
    MaterialStockOwnerOut,
    StocktakeIn,
    StocktakeOut,
)
from operations.services import inventory as service

router = Router(tags=["Kho"])
stocktakes_router = Router(tags=["Kho"])


def _row(row: service.StockRow) -> dict[str, Any]:
    grade = row.grade
    return {
        "material_id": grade.material_id,
        "material_name": grade.material.name,
        "grade_id": grade.pk,
        "grade_name": grade.name,
        **asdict(row.total),
        "controlled": asdict(row.controlled),
        "general": asdict(row.general),
    }


@router.get(
    "/materials",
    auth=ANY_STAFF,
    response=MaterialStockOwnerOut | MaterialStockOut,
    summary="Tồn kho nguyên liệu theo hạng và luồng",
)
def get_material_stock(request: HttpRequest) -> Schema:
    stock = service.material_stock()
    data = {"rows": [_row(row) for row in stock.rows], "reserved": asdict(stock.reserved)}
    actor = cast(User, request.user)  # RoleAuth đã chắc chắn là người dùng đăng nhập
    return pick_out(actor, MaterialStockOwnerOut, MaterialStockOut, data)


@stocktakes_router.post(
    "",
    auth=ANY_STAFF,
    response=StocktakeOut,
    summary="Kiểm kê lô quế: so mã đã quét với lô trong kho (không sửa dữ liệu)",
)
def run_stocktake(request: HttpRequest, payload: StocktakeIn) -> dict[str, Any]:
    result = service.stocktake(payload.scanned_codes)
    return {
        "matched": result.matched,
        "missing": [
            {
                "code": lot.code,
                "material": lot.material.name,
                "grade": lot.grade.name,
                "weight_kg": lot.weight_kg,
            }
            for lot in result.missing
        ],
        "unexpected": [asdict(item) for item in result.unexpected],
    }
