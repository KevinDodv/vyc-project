"""Router `/api/v1/receipts` (TK mục 9, phiếu nhập): cả hai vai, quyền sửa/huỷ theo BR-05.

WORKSHOP không thấy giá, trừ phiếu chính mình đang lập (xem, tạo, sửa, in). Danh sách luôn ẩn giá
với WORKSHOP (backend.md 4.3).
"""

from __future__ import annotations

import datetime
from typing import Annotated, Any, cast

from django.http import HttpRequest
from ninja import Query, Router, Schema, Status

from accounts.models import User
from catalog.services.suppliers import area_label
from core.pagination import DEFAULT_PAGE_SIZE, Page, paginate
from core.permissions import ANY_STAFF, pick_out
from operations.api.schemas.receipts import (
    ReceiptCancelIn,
    ReceiptIn,
    ReceiptOut,
    ReceiptOwnerOut,
    ReceiptPatch,
    ReceiptPrintOut,
    ReceiptPrintOwnerOut,
    ReceiptSavedOut,
    ReceiptSavedOwnerOut,
)
from operations.models import LotStatus, MaterialLot, Receipt
from operations.services import receiving as service

router = Router(tags=["Nhập hàng"])


def _actor(request: HttpRequest) -> User:
    return cast(User, request.user)  # RoleAuth đã chắc chắn là người dùng đăng nhập


def _line_data(lot: MaterialLot) -> dict[str, Any]:
    """Đủ cả giá; schema được chọn theo vai quyết định trường nào ra ngoài."""
    return {
        "id": lot.pk,
        "code": lot.code,
        "line_no": lot.line_no,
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


def _receipt_data(receipt: Receipt, lots: list[MaterialLot] | None = None) -> dict[str, Any]:
    all_lots = list(receipt.lots.all())  # đã prefetch, theo line_no
    live = [lot for lot in all_lots if lot.status != LotStatus.CANCELLED]
    plot = next((lot.plot for lot in live or all_lots), None)
    supplier = receipt.supplier
    return {
        "id": receipt.pk,
        "code": receipt.code,
        "receipt_date": receipt.receipt_date,
        "supplier_id": supplier.pk,
        "supplier_code": supplier.code,
        "supplier_name": supplier.name,
        "supplier_area_name": area_label(supplier.area),
        "plot_id": plot.pk if plot else None,
        "plot_code": plot.code if plot else None,
        "total_kg": receipt.total_kg,
        "total_amount": receipt.total_amount,
        "note": receipt.note,
        "status": receipt.status,
        "cancel_reason": receipt.cancel_reason,
        "created_by_id": receipt.created_by_id,
        "created_by_name": receipt.created_by.full_name,
        "created_at": receipt.created_at,
        "updated_at": receipt.updated_at,
        "lines": [_line_data(lot) for lot in (all_lots if lots is None else lots)],
    }


def _receipt_out(actor: User, receipt: Receipt) -> Schema:
    return pick_out(
        actor,
        ReceiptOwnerOut,
        ReceiptOut,
        _receipt_data(receipt),
        own_draft=service.is_own_draft(receipt, actor),
    )


def _saved_out(actor: User, result: service.ReceiptSaved) -> Schema:
    data = _receipt_data(result.receipt)
    data["warnings"] = [
        {"code": w.code, "message": w.message, "line_no": w.line_no} for w in result.warnings
    ]
    return pick_out(
        actor,
        ReceiptSavedOwnerOut,
        ReceiptSavedOut,
        data,
        own_draft=service.is_own_draft(result.receipt, actor),
    )


@router.get(
    "",
    auth=ANY_STAFF,
    response=Page[ReceiptOwnerOut] | Page[ReceiptOut],
    summary="Danh sách phiếu nhập (mới nhất trước)",
)
def list_receipts(
    request: HttpRequest,
    date_from: Annotated[datetime.date | None, Query(alias="from")] = None,
    date_to: Annotated[datetime.date | None, Query(alias="to")] = None,
    supplier_id: int | None = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(DEFAULT_PAGE_SIZE, ge=1, le=200),
) -> Schema:
    qs = service.list_receipts(date_from=date_from, date_to=date_to, supplier_id=supplier_id)
    rows, total = paginate(qs, page, page_size)
    data = {
        "items": [_receipt_data(r) for r in rows],
        "total": total,
        "page": page,
        "page_size": page_size,
    }
    return pick_out(_actor(request), Page[ReceiptOwnerOut], Page[ReceiptOut], data)


@router.get(
    "/{receipt_id}",
    auth=ANY_STAFF,
    response=ReceiptOwnerOut | ReceiptOut,
    summary="Một phiếu nhập",
)
def get_receipt(request: HttpRequest, receipt_id: int) -> Schema:
    return _receipt_out(_actor(request), service.get_receipt(receipt_id))


@router.post(
    "",
    auth=ANY_STAFF,
    response={201: ReceiptSavedOwnerOut | ReceiptSavedOut},
    summary="Lập phiếu nhập: mỗi dòng thành một lô nguyên liệu",
)
def create_receipt(request: HttpRequest, payload: ReceiptIn) -> Status:
    actor = _actor(request)
    data = service.ReceiptCreate(
        supplier_id=payload.supplier_id,
        plot_id=payload.plot_id,
        note=payload.note,
        lines=[service.LineInput(**line.model_dump()) for line in payload.lines],
    )
    return Status(201, _saved_out(actor, service.create_receipt(data=data, actor=actor)))


@router.patch(
    "/{receipt_id}",
    auth=ANY_STAFF,
    response=ReceiptSavedOwnerOut | ReceiptSavedOut,
    summary="Sửa phiếu nhập (BR-05)",
)
def update_receipt(request: HttpRequest, receipt_id: int, payload: ReceiptPatch) -> Schema:
    actor = _actor(request)
    lines = (
        None
        if payload.lines is None
        else [service.LineInput(**line.model_dump()) for line in payload.lines]
    )
    data = service.ReceiptUpdate(
        plot_id=payload.plot_id, lines=lines, reason=payload.reason, **payload.note_fields()
    )
    result = service.update_receipt(receipt_id=receipt_id, data=data, actor=actor)
    return _saved_out(actor, result)


@router.post(
    "/{receipt_id}/cancel",
    auth=ANY_STAFF,
    response=ReceiptOwnerOut | ReceiptOut,
    summary="Huỷ phiếu nhập và các lô của phiếu (BR-05)",
)
def cancel_receipt(
    request: HttpRequest, receipt_id: int, payload: ReceiptCancelIn | None = None
) -> Schema:
    actor = _actor(request)
    reason = payload.reason if payload else None
    receipt = service.cancel_receipt(receipt_id=receipt_id, reason=reason, actor=actor)
    return _receipt_out(actor, receipt)


@router.get(
    "/{receipt_id}/print",
    auth=ANY_STAFF,
    response=ReceiptPrintOwnerOut | ReceiptPrintOut,
    summary="Dữ liệu in phiếu nhập và tem lô",
)
def print_receipt(request: HttpRequest, receipt_id: int) -> Schema:
    actor = _actor(request)
    receipt = service.get_printable_receipt(receipt_id)
    live = [lot for lot in receipt.lots.all() if lot.status != LotStatus.CANCELLED]
    labels = [
        {
            "code": lot.code,
            "material_name": lot.material.name,
            "grade_name": lot.grade.name,
            "weight_kg": lot.weight_kg,
            "receipt_date": receipt.receipt_date,
            "supplier_name": receipt.supplier.name,
            "stream": lot.stream,
        }
        for lot in live
    ]
    return pick_out(
        actor,
        ReceiptPrintOwnerOut,
        ReceiptPrintOut,
        {"receipt": _receipt_data(receipt, live), "labels": labels},
        own_draft=service.is_own_draft(receipt, actor),
    )
