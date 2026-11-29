"""Router `/api/v1/issues` (TK mục 9, phiếu xuất): cả hai vai, huỷ theo quyền như BR-05.

WORKSHOP xem được danh sách và từng phiếu nhưng không thấy giá và tỷ lệ cân bán / cân mua,
trừ phiếu chính mình đang lập (xem, tạo, in). Danh sách và phản hồi huỷ (phiếu đã CANCELLED)
luôn ẩn hai trường đó với WORKSHOP, kể cả phiếu của mình (backend.md 4.3).
Phiếu xuất không sửa được (BR-06).
"""

from __future__ import annotations

import datetime
from decimal import Decimal
from typing import Annotated, Any, cast

from django.http import HttpRequest
from ninja import Query, Router, Schema, Status

from accounts.models import User
from core.pagination import DEFAULT_PAGE_SIZE, Page, paginate
from core.permissions import ANY_STAFF, pick_out
from operations.api.schemas.issues import (
    IssueCancelIn,
    IssueIn,
    IssueOut,
    IssueOwnerOut,
    IssuePrintOut,
    IssuePrintOwnerOut,
    Kind,
)
from operations.models import Issue, IssueLine, MaterialLot
from operations.services import sales as service

router = Router(tags=["Xuất hàng"])


def _actor(request: HttpRequest) -> User:
    return cast(User, request.user)  # RoleAuth đã chắc chắn là người dùng đăng nhập


def _lot_data(lot: MaterialLot, line: IssueLine) -> dict[str, Any]:
    assert line.grade is not None  # noqa: S101  # dòng quế khô luôn có hạng (CHECK của bảng)
    return {
        "id": lot.pk,
        "code": lot.code,
        "grade_id": lot.grade_id,
        "grade_rank": lot.grade.rank,
        "grade_name": lot.grade.name,
        "graded_from": lot.grade.rank if lot.grade_id != line.grade_id else None,
        "weight_kg": lot.weight_kg,
        "stream": lot.stream,
    }


def _line_data(line: IssueLine) -> dict[str, Any]:
    """Đủ cả giá và tỷ lệ; schema chọn theo vai quyết định trường nào ra ngoài."""
    assert line.material is not None  # noqa: S101  # GĐ1 chỉ có dòng quế khô
    assert line.grade is not None  # noqa: S101
    assert line.weight_kg is not None  # noqa: S101
    lots = list(line.lots.all())  # đã prefetch
    bought = sum((lot.weight_kg for lot in lots), Decimal("0.00"))
    return {
        "id": line.pk,
        "line_no": line.line_no,
        "material_id": line.material_id,
        "material_name": line.material.name,
        "grade_id": line.grade_id,
        "grade_rank": line.grade.rank,
        "grade_name": line.grade.name,
        "weight_kg": line.weight_kg,
        "lots": [_lot_data(lot, line) for lot in lots],
        "unit_price": line.unit_price,
        "amount": line.amount,
        "bought_weight_kg": bought if lots else None,
        "sell_ratio_pct": service.sell_ratio_pct(line.weight_kg, bought),
    }


def _issue_data(issue: Issue) -> dict[str, Any]:
    lines = [_line_data(line) for line in issue.lines.all()]  # đã prefetch, theo line_no
    customer = issue.customer
    return {
        "id": issue.pk,
        "code": issue.code,
        "issue_date": issue.issue_date,
        "kind": issue.kind,
        "customer_id": customer.pk,
        "customer_code": customer.code,
        "customer_name": customer.name,
        "customer_phone": customer.phone,
        "customer_address": customer.address,
        "channel": issue.channel,
        "total_kg": sum((line["weight_kg"] for line in lines), Decimal("0.00")),
        "total_amount": issue.total_amount,
        "status": issue.status,
        "cancel_reason": issue.cancel_reason,
        "created_by_id": issue.created_by_id,
        "created_by_name": issue.created_by.full_name,
        "created_at": issue.created_at,
        "updated_at": issue.updated_at,
        "lines": lines,
    }


def _issue_out(actor: User, issue: Issue) -> Schema:
    return pick_out(
        actor,
        IssueOwnerOut,
        IssueOut,
        _issue_data(issue),
        own_draft=service.is_own_draft(issue, actor),
    )


@router.get(
    "",
    auth=ANY_STAFF,
    response=Page[IssueOwnerOut] | Page[IssueOut],
    summary="Danh sách phiếu xuất (mới nhất trước)",
)
def list_issues(
    request: HttpRequest,
    date_from: Annotated[datetime.date | None, Query(alias="from")] = None,
    date_to: Annotated[datetime.date | None, Query(alias="to")] = None,
    kind: Kind | None = None,
    customer_id: int | None = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(DEFAULT_PAGE_SIZE, ge=1, le=200),
) -> Schema:
    qs = service.list_issues(
        date_from=date_from, date_to=date_to, kind=kind, customer_id=customer_id
    )
    rows, total = paginate(qs, page, page_size)
    data = {
        "items": [_issue_data(i) for i in rows],
        "total": total,
        "page": page,
        "page_size": page_size,
    }
    return pick_out(_actor(request), Page[IssueOwnerOut], Page[IssueOut], data)


@router.get(
    "/{issue_id}",
    auth=ANY_STAFF,
    response=IssueOwnerOut | IssueOut,
    summary="Một phiếu xuất",
)
def get_issue(request: HttpRequest, issue_id: int) -> Schema:
    return _issue_out(_actor(request), service.get_issue(issue_id))


@router.post(
    "",
    auth=ANY_STAFF,
    response={201: IssueOwnerOut | IssueOut},
    summary="Lập phiếu xuất quế khô: các lô đã quét chuyển sang đã bán",
)
def create_issue(request: HttpRequest, payload: IssueIn) -> Status:
    actor = _actor(request)
    data = service.IssueCreate(
        kind=payload.kind,
        customer_id=payload.customer_id,
        channel=payload.channel,
        lines=[service.IssueLineInput(**line.model_dump()) for line in payload.lines],
    )
    return Status(201, _issue_out(actor, service.create_issue(data=data, actor=actor)))


@router.post(
    "/{issue_id}/cancel",
    auth=ANY_STAFF,
    response=IssueOwnerOut | IssueOut,
    summary="Huỷ phiếu xuất, lô về kho (BR-06)",
)
def cancel_issue(
    request: HttpRequest, issue_id: int, payload: IssueCancelIn | None = None
) -> Schema:
    actor = _actor(request)
    reason = payload.reason if payload else None
    issue = service.cancel_issue(issue_id=issue_id, reason=reason, actor=actor)
    return _issue_out(actor, issue)


@router.get(
    "/{issue_id}/print",
    auth=ANY_STAFF,
    response=IssuePrintOwnerOut | IssuePrintOut,
    summary="Dữ liệu in phiếu xuất",
)
def print_issue(request: HttpRequest, issue_id: int) -> Schema:
    actor = _actor(request)
    issue = service.get_printable_issue(issue_id)
    return pick_out(
        actor,
        IssuePrintOwnerOut,
        IssuePrintOut,
        {"issue": _issue_data(issue)},
        own_draft=service.is_own_draft(issue, actor),
    )
