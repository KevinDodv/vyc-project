"""Router `/api/v1/material-lots` (TK mục 9, lô nguyên liệu): cả hai vai, xưởng không thấy giá."""

from __future__ import annotations

from typing import Any, Literal, cast

from django.http import HttpRequest
from ninja import Router, Schema

from accounts.models import User
from core.permissions import ANY_STAFF, pick_out
from operations.api.schemas.receipts import MaterialLotOut, MaterialLotOwnerOut
from operations.models import MaterialLot
from operations.services import receiving as service

router = Router(tags=["Kho"])

LotStatusLiteral = Literal["IN_STOCK", "RESERVED", "USED", "SOLD", "CANCELLED"]
StreamLiteral = Literal["CONTROLLED", "GENERAL"]


def _actor(request: HttpRequest) -> User:
    return cast(User, request.user)  # RoleAuth đã chắc chắn là người dùng đăng nhập


def _lot_out(actor: User, lot: MaterialLot) -> Schema:
    receipt = lot.receipt
    data: dict[str, Any] = {
        "id": lot.pk,
        "code": lot.code,
        "receipt_id": receipt.pk,
        "receipt_code": receipt.code,
        "receipt_date": receipt.receipt_date,
        "supplier_id": receipt.supplier_id,
        "supplier_name": receipt.supplier.name,
        "material_id": lot.material_id,
        "material_name": lot.material.name,
        "grade_id": lot.grade_id,
        "grade_name": lot.grade.name,
        "weight_kg": lot.weight_kg,
        "plot_id": lot.plot_id,
        "stream": lot.stream,
        "status": lot.status,
        "unit_price": lot.unit_price,
        "amount": lot.amount,
    }
    return pick_out(actor, MaterialLotOwnerOut, MaterialLotOut, data)


@router.get(
    "",
    auth=ANY_STAFF,
    response=list[MaterialLotOwnerOut | MaterialLotOut],
    summary="Lô nguyên liệu (cũ nhất trước)",
)
def list_material_lots(
    request: HttpRequest,
    status: LotStatusLiteral | None = None,
    material_id: int | None = None,
    grade_id: int | None = None,
    stream: StreamLiteral | None = None,
) -> list[Schema]:
    actor = _actor(request)
    lots = service.list_lots(
        status=status, material_id=material_id, grade_id=grade_id, stream=stream
    )
    return [_lot_out(actor, lot) for lot in lots]


@router.get(
    "/by-code/{code}",
    auth=ANY_STAFF,
    response=MaterialLotOwnerOut | MaterialLotOut,
    summary="Tra một lô theo mã quét",
)
def get_material_lot_by_code(request: HttpRequest, code: str) -> Schema:
    return _lot_out(_actor(request), service.get_lot_by_code(code))
