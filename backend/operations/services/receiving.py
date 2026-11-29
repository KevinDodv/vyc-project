"""Service phiếu nhập quế khô và lô nguyên liệu (TK mục 6.2, 9; BR-02..05, BR-19, BR-20).

Quy tắc giữ ở đây:
- Một phiếu = một giao dịch: receipt + mỗi dòng một material_lot + audit_log.
- Luồng của lô chụp lúc lưu lô (BR-02); người bán chưa duyệt hoặc thương lái thì GENERAL (BR-03).
- Người bán có 1 đồi đang dùng thì tự gắn, từ 2 đồi thì phải chọn.
- Đơn giá mặc định là giá mua của ngày phiếu hoặc ngày gần nhất trước đó; lệch quá ngưỡng thì
  chỉ cảnh báo (BR-04).
- Sửa, huỷ theo BR-05. Sửa không xoá dòng: dòng bị bỏ thành lô CANCELLED (BR-19) và không tính
  vào tổng. Huỷ phiếu giữ nguyên tổng kg, tổng tiền.

Thứ tự khoá: receipt → material_lot → supplier → material → grade → code_counter. Khoá người bán
và nguyên liệu, hạng cùng hàng mà `catalog` khoá khi ngừng dùng, nên BR-21 không bị chen ngang.
"""

from __future__ import annotations

import datetime
from collections.abc import Sequence
from dataclasses import dataclass
from decimal import ROUND_HALF_UP, Decimal

from django.db import transaction
from django.db.models import Prefetch, QuerySet

from accounts.models import User
from catalog.models import (
    ActiveStatus,
    Grade,
    Material,
    Plot,
    Supplier,
    SupplierKind,
    SupplierStream,
)
from catalog.services import prices as price_service
from catalog.services import settings as setting_service
from catalog.services.products import UNSET, _Unset
from core import audit, codes
from core.errors import ApiError, BusinessError
from core.models import AuditAction
from core.roles import Role
from core.timeutil import to_vn_date, today_vn
from operations.models import DocumentStatus, LotStatus, MaterialLot, Receipt

PRICE_DEVIATION_WARNING = "PRICE_DEVIATION"
EDIT_PAST_DAY_MESSAGE = "Chỉ chủ doanh nghiệp được sửa phiếu ngày trước"  # câu của AC-05
EDIT_OTHERS_MESSAGE = "Bạn chỉ sửa, huỷ được phiếu do mình lập"
# Cận của cột numeric(10,2).
MAX_TOTAL_KG = Decimal("99999999.99")


@dataclass(frozen=True)
class LineInput:
    """Một dòng của body. `id` là id lô đang có (chỉ khi sửa phiếu); None là dòng mới."""

    material_id: int
    grade_id: int
    weight_kg: Decimal
    unit_price: int | None = None
    id: int | None = None


@dataclass(frozen=True)
class ReceiptCreate:
    supplier_id: int
    lines: list[LineInput]
    plot_id: int | None = None
    note: str | None = None


@dataclass(frozen=True)
class ReceiptUpdate:
    """`lines` None: giữ nguyên các dòng. Có `lines`: đó là toàn bộ dòng còn lại của phiếu."""

    note: str | _Unset | None = UNSET
    plot_id: int | None = None  # None: giữ đồi đang gắn
    lines: list[LineInput] | None = None
    reason: str | None = None


@dataclass(frozen=True)
class PriceWarning:
    """Cảnh báo không chặn, đi kèm response của POST, PATCH."""

    code: str
    message: str
    line_no: int


@dataclass(frozen=True)
class ReceiptSaved:
    receipt: Receipt
    warnings: list[PriceWarning]


# ----------------------------------------------------------------------------- đọc


def receipt_queryset() -> QuerySet[Receipt]:
    lots = MaterialLot.objects.select_related("material", "grade", "plot").order_by("line_no")
    return Receipt.objects.select_related("supplier__area__parent", "created_by").prefetch_related(
        Prefetch("lots", queryset=lots)
    )


def get_receipt(receipt_id: int) -> Receipt:
    return receipt_queryset().get(pk=receipt_id)


def list_receipts(
    *,
    date_from: datetime.date | None = None,
    date_to: datetime.date | None = None,
    supplier_id: int | None = None,
) -> QuerySet[Receipt]:
    """Phiếu mới nhất trước, gồm cả phiếu đã huỷ. Khoảng ngày tính cả hai đầu."""
    qs = receipt_queryset()
    if date_from is not None:
        qs = qs.filter(receipt_date__gte=date_from)
    if date_to is not None:
        qs = qs.filter(receipt_date__lte=date_to)
    if supplier_id is not None:
        qs = qs.filter(supplier_id=supplier_id)
    return qs.order_by("-receipt_date", "-pk")


def get_printable_receipt(receipt_id: int) -> Receipt:
    """Phiếu để in kèm tem lô. Phiếu đã huỷ thì không in, tránh dán tem cho lô không còn."""
    receipt = get_receipt(receipt_id)
    _require_saved(receipt)
    return receipt


def is_own_draft(receipt: Receipt, actor: User) -> bool:
    """Phiếu `actor` đang lập: của mình, còn hiệu lực, lập hôm nay giờ VN (backend.md mục 9)."""
    return (
        receipt.created_by_id == actor.pk
        and receipt.status == DocumentStatus.SAVED
        and to_vn_date(receipt.created_at) == today_vn()
    )


def _lot_queryset() -> QuerySet[MaterialLot]:
    return MaterialLot.objects.select_related("receipt__supplier", "material", "grade")


def list_lots(
    *,
    status: str | None = None,
    material_id: int | None = None,
    grade_id: int | None = None,
    stream: str | None = None,
) -> QuerySet[MaterialLot]:
    """Lô cũ nhất trước (màn xuất lấy lô cũ trước)."""
    qs = _lot_queryset()
    if status:
        qs = qs.filter(status=status)
    if material_id is not None:
        qs = qs.filter(material_id=material_id)
    if grade_id is not None:
        qs = qs.filter(grade_id=grade_id)
    if stream:
        qs = qs.filter(stream=stream)
    return qs.order_by("receipt__receipt_date", "pk")


def get_lot_by_code(code: str) -> MaterialLot:
    return _lot_queryset().get(code=code.strip().upper())


# ----------------------------------------------------------------------------- quy tắc


def line_amount(weight_kg: Decimal, unit_price: int) -> int:
    """BR-04: round(kg nhân đơn giá), nửa đồng làm tròn lên."""
    return int((weight_kg * unit_price).quantize(Decimal(1), rounding=ROUND_HALF_UP))


def lot_stream(supplier: Supplier) -> str:
    """BR-02, BR-03."""
    if not supplier.approved or supplier.kind == SupplierKind.TRADER:
        return SupplierStream.GENERAL
    return supplier.stream


def _vnd(value: int) -> str:
    return f"{value:,}".replace(",", ".")


def _clean_text(value: str | None) -> str | None:
    return (value or "").strip() or None


def _resolve_plot(supplier: Supplier, plot_id: int | None) -> Plot | None:
    plots = list(supplier.plots.filter(status=ActiveStatus.ACTIVE).order_by("pk"))
    if plot_id is None:
        if len(plots) >= 2:
            raise ApiError(
                "PLOT_REQUIRED",
                f"{supplier.name} có {len(plots)} đồi quế, hãy chọn đồi",
                field="plot_id",
            )
        return plots[0] if plots else None
    for plot in plots:
        if plot.pk == plot_id:
            return plot
    raise ApiError(
        "PLOT_INVALID",
        f"Đồi quế đã chọn không phải của {supplier.name} hoặc đã ngừng dùng",
        field="plot_id",
    )


def _lock_grades(lines: Sequence[LineInput]) -> dict[int, Grade]:
    """Khoá nguyên liệu rồi hạng của `lines` và kiểm: hạng thuộc nguyên liệu, cả hai đang dùng."""
    materials = {
        m.pk: m
        for m in Material.objects.select_for_update()
        .filter(pk__in={line.material_id for line in lines})
        .order_by("pk")
    }
    grades = {
        g.pk: g
        for g in Grade.objects.select_for_update()
        .filter(pk__in={line.grade_id for line in lines})
        .order_by("pk")
    }
    for line in lines:
        material = materials.get(line.material_id)
        grade = grades.get(line.grade_id)
        if (
            material is None
            or grade is None
            or grade.material_id != material.pk
            or material.status != ActiveStatus.ACTIVE
            or grade.status != ActiveStatus.ACTIVE
        ):
            raise ApiError(
                "GRADE_INVALID",
                "Nguyên liệu hoặc hạng không đúng hoặc đã ngừng dùng",
                field="lines",
                material_id=line.material_id,
                grade_id=line.grade_id,
            )
    return grades


def _board_prices(date: datetime.date) -> dict[int, int]:
    """Giá mua hiệu lực tại `date` theo hạng; hạng chưa từng có giá thì không có trong dict."""
    return {
        cell.grade_id: cell.buy_price
        for cell in price_service.get_sheet(date).items
        if cell.buy_price is not None
    }


def _default_price(line: LineInput, board: dict[int, int], line_no: int) -> int:
    price = board.get(line.grade_id)
    if price is None:
        raise ApiError(
            "UNIT_PRICE_REQUIRED",
            f"Dòng {line_no}: hạng này chưa có giá, hãy gõ đơn giá",
            field="lines",
            rule="BR-04",
            line_no=line_no,
        )
    return price


def _price_warnings(lots: Sequence[MaterialLot], board: dict[int, int]) -> list[PriceWarning]:
    """BR-04: đơn giá lệch quá `price_deviation_pct` % so với bảng giá thì cảnh báo."""
    percent: int = setting_service.get_value("price_deviation_pct")
    warnings = []
    for lot in lots:
        reference = board.get(lot.grade_id)
        if reference is None or abs(lot.unit_price - reference) * 100 <= percent * reference:
            continue
        warnings.append(
            PriceWarning(
                PRICE_DEVIATION_WARNING,
                f"Dòng {lot.line_no}: đơn giá {_vnd(lot.unit_price)} đ/kg lệch quá {percent}% "
                f"so với bảng giá {_vnd(reference)} đ/kg",
                lot.line_no,
            )
        )
    return warnings


def _set_totals(receipt: Receipt, lots: Sequence[MaterialLot]) -> None:
    total_kg = sum((lot.weight_kg for lot in lots), Decimal("0.00"))
    if total_kg > MAX_TOTAL_KG:
        raise ApiError("WEIGHT_TOO_LARGE", "Tổng số cân của phiếu quá lớn", field="lines")
    receipt.total_kg = total_kg
    receipt.total_amount = sum(lot.amount for lot in lots)


def _new_lot(
    receipt: Receipt,
    line: LineInput,
    *,
    line_no: int,
    plot_id: int | None,
    stream: str,
    board: dict[int, int],
) -> MaterialLot:
    """Dựng lô chưa lưu, chưa cấp mã."""
    price = line.unit_price
    if price is None:
        price = _default_price(line, board, line_no)
    return MaterialLot(
        receipt=receipt,
        line_no=line_no,
        material_id=line.material_id,
        grade_id=line.grade_id,
        weight_kg=line.weight_kg,
        unit_price=price,
        amount=line_amount(line.weight_kg, price),
        plot_id=plot_id,
        stream=stream,
        status=LotStatus.IN_STOCK,
    )


def _save_new_lot(lot: MaterialLot, actor: User, reason: str | None = None) -> None:
    lot.code = codes.material_lot_code(lot.receipt.receipt_date)
    lot.save()
    lot.refresh_from_db()  # audit chụp đúng giá trị đã lưu (120.50, không phải 120.5)
    audit.record(actor, lot, AuditAction.CREATE, reason=reason)


# ----------------------------------------------------------------------------- tạo


@transaction.atomic
def create_receipt(*, data: ReceiptCreate, actor: User) -> ReceiptSaved:
    if not data.lines:
        raise ApiError("RECEIPT_EMPTY", "Phiếu chưa có dòng hàng nào", field="lines")
    if any(line.id is not None for line in data.lines):
        raise ApiError("LINE_NOT_FOUND", "Phiếu mới không nhận id dòng", field="lines")
    supplier = Supplier.objects.select_for_update().filter(pk=data.supplier_id).first()
    if supplier is None or supplier.status != ActiveStatus.ACTIVE:
        raise ApiError(
            "SUPPLIER_INVALID", "Người bán không có hoặc đã ngừng dùng", field="supplier_id"
        )
    plot = _resolve_plot(supplier, data.plot_id)
    _lock_grades(data.lines)

    today = today_vn()
    board = _board_prices(today)
    receipt = Receipt(
        receipt_date=today,
        supplier=supplier,
        note=_clean_text(data.note),
        status=DocumentStatus.SAVED,
        created_by=actor,
    )
    stream = lot_stream(supplier)
    lots = [
        _new_lot(
            receipt,
            line,
            line_no=line_no,
            plot_id=plot.pk if plot else None,
            stream=stream,
            board=board,
        )
        for line_no, line in enumerate(data.lines, start=1)
    ]
    _set_totals(receipt, lots)
    receipt.code = codes.receipt_code(today)
    receipt.save()
    receipt.refresh_from_db()
    audit.record(actor, receipt, AuditAction.CREATE)
    for lot in lots:
        lot.receipt = receipt
        _save_new_lot(lot, actor)
    return ReceiptSaved(get_receipt(receipt.pk), _price_warnings(lots, board))


# ----------------------------------------------------------------------------- sửa, huỷ (BR-05)


def _require_saved(receipt: Receipt) -> None:
    if receipt.status != DocumentStatus.SAVED:
        raise BusinessError(
            "RECEIPT_CANCELLED",
            f"Phiếu {receipt.code} đã huỷ",
            rule="BR-05",
            receipt_code=receipt.code,
        )


def _lock_for_change(
    receipt_id: int, actor: User, reason: str | None
) -> tuple[Receipt, list[MaterialLot]]:
    """Khoá phiếu rồi các lô, kiểm quyền và trạng thái theo BR-05. Trả các lô còn hiệu lực."""
    receipt = Receipt.objects.select_for_update().get(pk=receipt_id)
    same_day = to_vn_date(receipt.created_at) == today_vn()
    if actor.role != Role.OWNER:
        message = None
        if not same_day:
            message = EDIT_PAST_DAY_MESSAGE
        elif receipt.created_by_id != actor.pk:
            message = EDIT_OTHERS_MESSAGE
        if message is not None:
            raise BusinessError("RECEIPT_EDIT_FORBIDDEN", message, rule="BR-05", status=403)
    _require_saved(receipt)
    if not same_day and reason is None:
        raise BusinessError(
            "REASON_REQUIRED",
            "Phiếu đã qua ngày lập, hãy ghi lý do",
            rule="BR-05",
            status=400,
            field="reason",
        )
    lots = list(MaterialLot.objects.select_for_update().filter(receipt=receipt).order_by("pk"))
    live = [lot for lot in lots if lot.status != LotStatus.CANCELLED]
    for lot in live:
        if lot.status != LotStatus.IN_STOCK:
            raise BusinessError(
                "LOT_NOT_IN_STOCK",
                f"Lô {lot.code} không còn trong kho ({LotStatus(lot.status).label.lower()}), "
                f"không sửa, huỷ được phiếu {receipt.code}",
                rule="BR-05",
                lot_code=lot.code,
            )
    return receipt, live


def _cancel_lot(lot: MaterialLot, actor: User, reason: str | None) -> None:
    before = audit.snapshot(lot)
    lot.status = LotStatus.CANCELLED
    lot.save(update_fields=["status", "updated_at"])
    audit.record(actor, lot, AuditAction.CANCEL, before=before, reason=reason)


def _check_line_ids(lines: Sequence[LineInput], live: dict[int, MaterialLot]) -> None:
    if not lines:
        raise ApiError(
            "RECEIPT_EMPTY",
            "Phiếu phải còn ít nhất một dòng; muốn bỏ hết thì huỷ phiếu",
            field="lines",
        )
    seen: set[int] = set()
    for line in lines:
        if line.id is None:
            continue
        if line.id not in live or line.id in seen:
            raise ApiError(
                "LINE_NOT_FOUND",
                "Dòng cần sửa không thuộc phiếu này, đã bỏ hoặc bị gửi hai lần",
                field="lines",
                lot_id=line.id,
            )
        seen.add(line.id)


def _edit_lot(lot: MaterialLot, line: LineInput, board: dict[int, int]) -> None:
    """Đặt giá trị mới lên lô. Không gửi đơn giá: giữ giá cũ, đổi hạng thì lấy giá bảng."""
    price = line.unit_price
    if price is None:
        price = (
            lot.unit_price
            if line.grade_id == lot.grade_id
            else _default_price(line, board, lot.line_no)
        )
    lot.material_id = line.material_id
    lot.grade_id = line.grade_id
    lot.weight_kg = line.weight_kg
    lot.unit_price = price
    lot.amount = line_amount(line.weight_kg, price)


@transaction.atomic
def update_receipt(*, receipt_id: int, data: ReceiptUpdate, actor: User) -> ReceiptSaved:
    """Sửa ghi chú, đồi, dòng hàng. Người bán không đổi được: huỷ phiếu rồi lập lại.

    Lô cũ giữ mã và luồng (BR-02); dòng thêm lúc sửa chụp luồng của người bán tại lúc này.
    Chỉ thứ thật sự đổi mới ghi audit_log.
    """
    reason = _clean_text(data.reason)
    receipt, live_lots = _lock_for_change(receipt_id, actor, reason)
    before = audit.snapshot(receipt)
    live = {lot.pk: lot for lot in live_lots}
    snapshots = {lot.pk: audit.snapshot(lot) for lot in live_lots}
    current_plot_id = min(live_lots, key=lambda lot: lot.line_no).plot_id if live_lots else None

    lines = data.lines
    if lines is not None:
        _check_line_ids(lines, live)
    added = [line for line in lines or [] if line.id is None]
    regraded = [
        line
        for line in lines or []
        if line.id is not None
        and (line.material_id, line.grade_id) != (live[line.id].material_id, live[line.id].grade_id)
    ]
    plot_changed = data.plot_id is not None and data.plot_id != current_plot_id

    plot_id = current_plot_id
    supplier = None
    if added or plot_changed:
        supplier = Supplier.objects.select_for_update().get(pk=receipt.supplier_id)
        # Phiếu chưa gắn đồi mà thêm dòng: dòng mới theo quy tắc chọn đồi như lúc lập phiếu,
        # để lô luồng kiểm soát không thiếu đồi.
        if plot_changed or current_plot_id is None:
            plot = _resolve_plot(supplier, data.plot_id)
            plot_id = plot.pk if plot else None
    if added or regraded:
        _lock_grades([*added, *regraded])

    board = _board_prices(receipt.receipt_date) if lines is not None else {}
    kept: list[MaterialLot] = []
    new_lots: list[MaterialLot] = []
    if lines is None:
        kept = live_lots
    else:
        last_no = max(
            MaterialLot.objects.filter(receipt=receipt).values_list("line_no", flat=True),
            default=0,
        )
        for line in lines:
            if line.id is None:
                assert supplier is not None  # noqa: S101  # có dòng mới thì đã khoá người bán
                last_no += 1
                new_lots.append(
                    _new_lot(
                        receipt,
                        line,
                        line_no=last_no,
                        plot_id=plot_id,
                        stream=lot_stream(supplier),
                        board=board,
                    )
                )
            else:
                _edit_lot(live[line.id], line, board)
                kept.append(live[line.id])

    kept_ids = {lot.pk for lot in kept}
    for lot in live_lots:
        if lot.pk not in kept_ids:
            _cancel_lot(lot, actor, reason)
    for lot in kept:
        lot.plot_id = plot_id if plot_changed else lot.plot_id
        old = snapshots[lot.pk]
        # So theo giá trị, không theo chuỗi: «10.0» và «10.00» là một.
        unchanged = lot.weight_kg == Decimal(old["weight_kg"]) and all(
            getattr(lot, name) == old[name]
            for name in ("material_id", "grade_id", "unit_price", "amount", "plot_id")
        )
        if unchanged:
            continue
        lot.save()
        lot.refresh_from_db()
        audit.record(actor, lot, AuditAction.UPDATE, before=old, reason=reason)
    for lot in new_lots:
        _save_new_lot(lot, actor, reason)

    _set_totals(receipt, [*kept, *new_lots])
    if not isinstance(data.note, _Unset):
        receipt.note = _clean_text(data.note)
    changed = (
        receipt.note != before["note"]
        or receipt.total_kg != Decimal(before["total_kg"])
        or receipt.total_amount != before["total_amount"]
    )
    if changed:
        receipt.save()
        receipt.refresh_from_db()
        audit.record(actor, receipt, AuditAction.UPDATE, before=before, reason=reason)
    warned = [] if lines is None else [*kept, *new_lots]
    return ReceiptSaved(get_receipt(receipt.pk), _price_warnings(warned, board))


@transaction.atomic
def cancel_receipt(*, receipt_id: int, reason: str | None, actor: User) -> Receipt:
    """Huỷ phiếu: mọi lô còn hiệu lực thành CANCELLED (BR-05)."""
    reason = _clean_text(reason)
    receipt, live_lots = _lock_for_change(receipt_id, actor, reason)
    before = audit.snapshot(receipt)
    for lot in live_lots:
        _cancel_lot(lot, actor, reason)
    receipt.status = DocumentStatus.CANCELLED
    receipt.cancel_reason = reason
    receipt.save(update_fields=["status", "cancel_reason", "updated_at"])
    audit.record(actor, receipt, AuditAction.CANCEL, before=before, reason=reason)
    return get_receipt(receipt.pk)
