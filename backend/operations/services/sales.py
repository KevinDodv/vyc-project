"""Service phiếu xuất quế khô (TK mục 6.3, 9; BR-01, 06, 07, 19, 20, 21).

Quy tắc giữ ở đây:
- Một phiếu = một giao dịch: issue + issue_line + đổi lô sang SOLD + audit_log.
- Mỗi lô chỉ thuộc một dòng xuất (BR-07): khoá các lô theo id rồi mới đọc trạng thái. Lô phải
  cùng nguyên liệu với dòng; khác hạng thì vẫn xuất được (đã phân loại lại bằng tay).
- Đơn giá mặc định là giá bán của ngày phiếu hoặc ngày gần nhất trước đó; không có thì phải gõ.
- Không sửa phiếu, chỉ huỷ, cùng quyền như BR-05. Huỷ thì lô về IN_STOCK và rời dòng xuất.
- BR-21: không huỷ được nếu lô sẽ về kho trong khi người bán, nguyên liệu hay hạng của lô đã
  ngừng dùng (lúc lô đang SOLD thì `catalog` cho phép ngừng dùng).

Thứ tự khoá: issue → material_lot → supplier → material → grade → code_counter.
"""

from __future__ import annotations

import datetime
from collections.abc import Sequence
from dataclasses import dataclass
from decimal import ROUND_HALF_UP, Decimal

from django.db import transaction
from django.db.models import Prefetch, QuerySet

from accounts.models import User
from catalog.models import ActiveStatus, Customer, CustomerKind, Grade, Material, Supplier
from catalog.services import prices as price_service
from core import audit, codes
from core.errors import ApiError, BusinessError
from core.models import AuditAction
from core.roles import Role
from core.timeutil import to_vn_date, today_vn
from operations.models import (
    DocumentStatus,
    Issue,
    IssueKind,
    IssueLine,
    LotStatus,
    MaterialLot,
    SalesChannel,
)
from operations.services.receiving import line_amount

PRODUCT_UNSUPPORTED_MESSAGE = "Chưa hỗ trợ đơn hàng thành phẩm"
CANCEL_PAST_DAY_MESSAGE = "Chỉ chủ doanh nghiệp được huỷ phiếu ngày trước"
CANCEL_OTHERS_MESSAGE = "Bạn chỉ huỷ được phiếu do mình lập"
# Cận của cột numeric(10,2); cũng giữ tổng tiền nằm trong bigint.
MAX_TOTAL_KG = Decimal("99999999.99")

# Kênh mặc định theo kiểu khách (TK 6.3). «Sàn» chưa biết sàn nào nên để OTHER.
DEFAULT_CHANNELS: dict[str, str] = {
    CustomerKind.EXPORTER: SalesChannel.EXPORTER,
    CustomerKind.AGENT: SalesChannel.AGENT,
    CustomerKind.CORPORATE: SalesChannel.CORPORATE,
    CustomerKind.RETAIL: SalesChannel.DIRECT,
    CustomerKind.MARKETPLACE: SalesChannel.OTHER,
}


@dataclass(frozen=True)
class IssueLineInput:
    material_id: int
    grade_id: int
    weight_kg: Decimal  # số cân lúc bán
    lot_codes: list[str]
    unit_price: int | None = None


@dataclass(frozen=True)
class IssueCreate:
    kind: str
    customer_id: int
    lines: list[IssueLineInput]
    channel: str | None = None


# ----------------------------------------------------------------------------- đọc


def issue_queryset() -> QuerySet[Issue]:
    lots = MaterialLot.objects.select_related("grade").order_by("pk")
    lines = (
        IssueLine.objects.select_related("material", "grade")
        .prefetch_related(Prefetch("lots", queryset=lots))
        .order_by("line_no")
    )
    return Issue.objects.select_related("customer", "created_by").prefetch_related(
        Prefetch("lines", queryset=lines)
    )


def get_issue(issue_id: int) -> Issue:
    return issue_queryset().get(pk=issue_id)


def list_issues(
    *,
    date_from: datetime.date | None = None,
    date_to: datetime.date | None = None,
    kind: str | None = None,
    customer_id: int | None = None,
) -> QuerySet[Issue]:
    """Phiếu mới nhất trước, gồm cả phiếu đã huỷ. Khoảng ngày tính cả hai đầu."""
    qs = issue_queryset()
    if date_from is not None:
        qs = qs.filter(issue_date__gte=date_from)
    if date_to is not None:
        qs = qs.filter(issue_date__lte=date_to)
    if kind is not None:
        qs = qs.filter(kind=kind)
    if customer_id is not None:
        qs = qs.filter(customer_id=customer_id)
    return qs.order_by("-issue_date", "-pk")


def get_printable_issue(issue_id: int) -> Issue:
    """Phiếu để in. Phiếu đã huỷ thì không in."""
    issue = get_issue(issue_id)
    _require_saved(issue)
    return issue


def is_own_draft(issue: Issue, actor: User) -> bool:
    """Phiếu `actor` đang lập: của mình, còn hiệu lực, lập hôm nay giờ VN (backend.md 4.3)."""
    return (
        issue.created_by_id == actor.pk
        and issue.status == DocumentStatus.SAVED
        and to_vn_date(issue.created_at) == today_vn()
    )


def sell_ratio_pct(sold_kg: Decimal, bought_kg: Decimal) -> Decimal | None:
    """Cân bán trên cân mua, %, một chữ số thập phân. Không còn lô (phiếu huỷ) thì None."""
    if bought_kg <= 0:
        return None
    return (sold_kg * 100 / bought_kg).quantize(Decimal("0.1"), rounding=ROUND_HALF_UP)


# ----------------------------------------------------------------------------- tạo


def _normalize_codes(lines: Sequence[IssueLineInput]) -> list[list[str]]:
    """Mã lô của từng dòng, viết hoa. Mỗi dòng ít nhất một lô, mỗi lô một lần trong phiếu."""
    seen: set[str] = set()
    result: list[list[str]] = []
    for line_no, line in enumerate(lines, start=1):
        line_codes = [code.strip().upper() for code in line.lot_codes]
        if not line_codes or "" in line_codes:
            raise ApiError(
                "LOT_REQUIRED",
                f"Dòng {line_no}: hãy quét hoặc chọn lô đem xuất",
                field="lines",
                line_no=line_no,
            )
        for code in line_codes:
            if code in seen:
                raise ApiError(
                    "LOT_DUPLICATE",
                    f"Lô {code} được chọn hai lần trong phiếu",
                    field="lines",
                    rule="BR-07",
                    lot_code=code,
                )
            seen.add(code)
        result.append(line_codes)
    return result


def _check_grade(line: IssueLineInput, grades: dict[int, Grade], line_no: int) -> None:
    grade = grades.get(line.grade_id)
    if (
        grade is None
        or grade.material_id != line.material_id
        or grade.status != ActiveStatus.ACTIVE
        or grade.material.status != ActiveStatus.ACTIVE
    ):
        raise ApiError(
            "GRADE_INVALID",
            f"Dòng {line_no}: nguyên liệu hoặc hạng không đúng hoặc đã ngừng dùng",
            field="lines",
            line_no=line_no,
        )


def _check_lot(lot: MaterialLot | None, code: str, line: IssueLineInput, line_no: int) -> None:
    if lot is None:
        raise ApiError(
            "LOT_NOT_FOUND",
            f"Dòng {line_no}: không có lô {code}",
            field="lines",
            line_no=line_no,
            lot_code=code,
        )
    if lot.status != LotStatus.IN_STOCK:
        raise BusinessError(
            "LOT_NOT_IN_STOCK",
            f"Lô {lot.code} không còn trong kho ({LotStatus(lot.status).label.lower()})",
            rule="BR-07",
            field="lines",
            line_no=line_no,
            lot_code=lot.code,
        )
    if lot.material_id != line.material_id:
        raise ApiError(
            "LOT_MATERIAL_MISMATCH",
            f"Dòng {line_no}: lô {lot.code} là nguyên liệu khác với dòng",
            field="lines",
            line_no=line_no,
            lot_code=lot.code,
        )


def _unit_price(line: IssueLineInput, board: dict[int, int], line_no: int) -> int:
    if line.unit_price is not None:
        return line.unit_price
    price = board.get(line.grade_id)
    if price is None:
        raise ApiError(
            "UNIT_PRICE_REQUIRED",
            f"Dòng {line_no}: hạng này chưa có giá bán, hãy gõ đơn giá",
            field="lines",
            line_no=line_no,
        )
    return price


def _sell_prices(date: datetime.date) -> dict[int, int]:
    """Giá bán hiệu lực tại `date` theo hạng. Giá 0 coi như chưa có, để không bán nhầm 0 đồng."""
    return {
        cell.grade_id: cell.sell_price
        for cell in price_service.get_sheet(date).items
        if cell.sell_price
    }


@transaction.atomic
def create_issue(*, data: IssueCreate, actor: User) -> Issue:
    if data.kind != IssueKind.DRY_CINNAMON:
        raise ApiError("ISSUE_KIND_UNSUPPORTED", PRODUCT_UNSUPPORTED_MESSAGE, field="kind")
    if not data.lines:
        raise ApiError("ISSUE_EMPTY", "Phiếu chưa có dòng hàng nào", field="lines")
    line_codes = _normalize_codes(data.lines)

    # BR-07: một câu khoá mọi lô theo id; ai đến sau chờ ở đây rồi đọc trạng thái mới.
    lots = {
        lot.code: lot
        for lot in MaterialLot.objects.select_for_update()
        .filter(code__in=[code for group in line_codes for code in group])
        .order_by("pk")
    }
    customer = Customer.objects.filter(pk=data.customer_id).first()
    if customer is None or customer.status != ActiveStatus.ACTIVE:
        raise ApiError(
            "CUSTOMER_INVALID", "Khách hàng không có hoặc đã ngừng dùng", field="customer_id"
        )
    grades = {
        g.pk: g
        for g in Grade.objects.select_related("material").filter(
            pk__in={line.grade_id for line in data.lines}
        )
    }
    today = today_vn()
    board = _sell_prices(today)

    prices: list[int] = []
    for line_no, (line, group) in enumerate(zip(data.lines, line_codes, strict=True), start=1):
        _check_grade(line, grades, line_no)
        for code in group:
            _check_lot(lots.get(code), code, line, line_no)
        prices.append(_unit_price(line, board, line_no))
    if sum((line.weight_kg for line in data.lines), Decimal(0)) > MAX_TOTAL_KG:
        raise ApiError("WEIGHT_TOO_LARGE", "Tổng số cân của phiếu quá lớn", field="lines")
    amounts = [
        line_amount(line.weight_kg, price) for line, price in zip(data.lines, prices, strict=True)
    ]

    issue = Issue.objects.create(
        code=codes.issue_code(today),
        issue_date=today,
        kind=IssueKind.DRY_CINNAMON,
        customer=customer,
        channel=data.channel or DEFAULT_CHANNELS[customer.kind],
        total_amount=sum(amounts),
        status=DocumentStatus.SAVED,
        created_by=actor,
    )
    audit.record(actor, issue, AuditAction.CREATE)
    for line_no, (line, group) in enumerate(zip(data.lines, line_codes, strict=True), start=1):
        issue_line = IssueLine.objects.create(
            issue=issue,
            line_no=line_no,
            material_id=line.material_id,
            grade_id=line.grade_id,
            weight_kg=line.weight_kg,
            unit_price=prices[line_no - 1],
            amount=amounts[line_no - 1],
        )
        issue_line.refresh_from_db()  # audit chụp đúng giá trị đã lưu
        audit.record(actor, issue_line, AuditAction.CREATE)
        for code in group:
            _move_lot(lots[code], LotStatus.SOLD, issue_line.pk, actor)
    return get_issue(issue.pk)


def _move_lot(
    lot: MaterialLot,
    status: LotStatus,
    issue_line_id: int | None,
    actor: User,
    reason: str | None = None,
) -> None:
    before = audit.snapshot(lot)
    lot.status = status
    lot.issue_line_id = issue_line_id
    lot.save(update_fields=["status", "issue_line", "updated_at"])
    audit.record(actor, lot, AuditAction.UPDATE, before=before, reason=reason)


# ----------------------------------------------------------------------------- huỷ (BR-06)


def _require_saved(issue: Issue) -> None:
    if issue.status != DocumentStatus.SAVED:
        raise BusinessError(
            "ISSUE_CANCELLED", f"Phiếu {issue.code} đã huỷ", rule="BR-06", issue_code=issue.code
        )


def _check_can_restock(issue: Issue, lots: Sequence[MaterialLot]) -> None:
    """BR-21: lô chỉ về kho khi người bán, nguyên liệu, hạng của lô còn đang dùng.

    Khoá đúng các hàng mà `catalog` khoá khi ngừng dùng, nên không bị chen ngang.
    """
    supplier_ids = MaterialLot.objects.filter(pk__in=[lot.pk for lot in lots]).values(
        "receipt__supplier_id"
    )
    suppliers = list(
        Supplier.objects.select_for_update().filter(pk__in=supplier_ids).order_by("pk")
    )
    materials = {
        m.pk: m
        for m in Material.objects.select_for_update()
        .filter(pk__in={lot.material_id for lot in lots})
        .order_by("pk")
    }
    grades = {
        g.pk: g
        for g in Grade.objects.select_for_update()
        .filter(pk__in={lot.grade_id for lot in lots})
        .order_by("pk")
    }
    blockers = [
        *(f"người bán «{s.name}»" for s in suppliers if s.status != ActiveStatus.ACTIVE),
        *(f"nguyên liệu «{m.name}»" for m in materials.values() if m.status != ActiveStatus.ACTIVE),
        *(
            f"hạng «{g.name}» của {materials[g.material_id].name}"
            for g in grades.values()
            if g.status != ActiveStatus.ACTIVE
        ),
    ]
    if blockers:
        raise BusinessError(
            "RESTOCK_BLOCKED",
            f"Chưa huỷ được phiếu {issue.code}: lô sẽ về kho nhưng {', '.join(blockers)} đã ngừng "
            "dùng. Chủ doanh nghiệp mở dùng lại rồi huỷ phiếu.",
            rule="BR-21",
            issue_code=issue.code,
        )


@transaction.atomic
def cancel_issue(*, issue_id: int, reason: str | None, actor: User) -> Issue:
    """Huỷ phiếu: lô SOLD về IN_STOCK, bỏ issue_line_id (BR-06). Quyền như BR-05."""
    reason = (reason or "").strip() or None
    issue = Issue.objects.select_for_update().get(pk=issue_id)
    same_day = to_vn_date(issue.created_at) == today_vn()
    if actor.role != Role.OWNER:
        message = None
        if not same_day:
            message = CANCEL_PAST_DAY_MESSAGE
        elif issue.created_by_id != actor.pk:
            message = CANCEL_OTHERS_MESSAGE
        if message is not None:
            raise BusinessError("ISSUE_CANCEL_FORBIDDEN", message, rule="BR-06", status=403)
    _require_saved(issue)
    if not same_day and reason is None:
        raise BusinessError(
            "REASON_REQUIRED",
            "Phiếu đã qua ngày lập, hãy ghi lý do",
            rule="BR-06",
            status=400,
            field="reason",
        )
    line_ids = list(issue.lines.values_list("pk", flat=True))
    lots = list(
        MaterialLot.objects.select_for_update().filter(issue_line_id__in=line_ids).order_by("pk")
    )
    _check_can_restock(issue, lots)
    for lot in lots:
        _move_lot(lot, LotStatus.IN_STOCK, None, actor, reason)
    before = audit.snapshot(issue)
    issue.status = DocumentStatus.CANCELLED
    issue.cancel_reason = reason
    issue.save(update_fields=["status", "cancel_reason", "updated_at"])
    audit.record(actor, issue, AuditAction.CANCEL, before=before, reason=reason)
    return get_issue(issue.pk)
