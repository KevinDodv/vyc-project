"""BR-05: quyền sửa, huỷ phiếu nhập; lô phải còn trong kho; huỷ phiếu thì lô CANCELLED."""

from __future__ import annotations

import datetime as dt
from typing import Any

import pytest
from django.db import connection
from django.test import Client
from django.test.utils import CaptureQueriesContext

from accounts.models import User
from catalog.models import Grade, Supplier
from core.models import AuditLog
from core.roles import Role
from operations.models import DocumentStatus, LotStatus, MaterialLot, Receipt
from operations.services import receiving as service
from operations.tests.receiving.conftest import (
    RECEIPTS,
    body,
    created,
    edit_line,
    line,
    made_on,
    make_yesterday,
    patch,
    post,
    start_of_today,
)

pytestmark = pytest.mark.django_db


@pytest.fixture
def saved(
    workshop_client: Client,
    controlled_supplier: Supplier,
    vq_grades: list[Grade],
    daily_prices: Any,
) -> dict[str, Any]:
    """Phiếu hai dòng do xưởng lập hôm nay."""
    lines = [line(vq_grades[0], "10"), line(vq_grades[1], "20")]
    return created(workshop_client, body(controlled_supplier, *lines))


def url(receipt: dict[str, Any], action: str = "") -> str:
    return f"{RECEIPTS}/{receipt['id']}{action}"


def test_br05_workshop_edits_own_receipt_today(
    workshop_client: Client, saved: dict[str, Any]
) -> None:
    first, second = saved["lines"]

    response = patch(
        workshop_client,
        url(saved),
        {"lines": [edit_line(first, weight_kg="15"), edit_line(second)], "note": " cân lại "},
    )

    assert response.status_code == 200, response.content
    data = response.json()
    assert data["note"] == "cân lại"
    assert data["total_kg"] == "35.00"
    assert data["total_amount"] == 15 * 60_000 + 20 * 50_000
    assert [row["code"] for row in data["lines"]] == [first["code"], second["code"]]


def test_br05_removed_line_becomes_cancelled_lot_and_receipt_stays_editable(
    workshop_client: Client, saved: dict[str, Any], vq_grades: list[Grade]
) -> None:
    first, second = saved["lines"]

    response = patch(
        workshop_client, url(saved), {"lines": [edit_line(second), line(vq_grades[2], "5")]}
    )

    assert response.status_code == 200, response.content
    rows = response.json()["lines"]
    assert [(r["line_no"], r["status"]) for r in rows] == [
        (1, "CANCELLED"),
        (2, "IN_STOCK"),
        (3, "IN_STOCK"),
    ]
    assert response.json()["total_kg"] == "25.00"
    assert response.json()["total_amount"] == 20 * 50_000 + 5 * 40_000
    printed = workshop_client.get(url(saved, "/print")).json()
    assert [label["code"] for label in printed["labels"]] == [rows[1]["code"], rows[2]["code"]]
    assert len(printed["receipt"]["lines"]) == 2

    # Dòng đã bỏ không sửa lại được, nhưng phiếu vẫn sửa và huỷ tiếp được.
    again = patch(workshop_client, url(saved), {"lines": [edit_line(first)]})
    assert (again.status_code, again.json()["code"]) == (400, "LINE_NOT_FOUND")
    assert post(workshop_client, url(saved, "/cancel")).status_code == 200


@pytest.mark.parametrize("action", ["patch", "cancel"])
def test_br05_workshop_forbidden_on_past_day(
    workshop_client: Client, saved: dict[str, Any], action: str
) -> None:
    make_yesterday(saved["id"])

    if action == "patch":
        response = patch(workshop_client, url(saved), {"note": "x", "reason": "lý do"})
    else:
        response = post(workshop_client, url(saved, "/cancel"), {"reason": "lý do"})

    assert response.status_code == 403
    assert response.json() == {
        "code": "RECEIPT_EDIT_FORBIDDEN",
        "message": "Chỉ chủ doanh nghiệp được sửa phiếu ngày trước",
        "details": {"rule": "BR-05"},
    }
    assert Receipt.objects.get().status == DocumentStatus.SAVED


def test_br05_day_boundary_is_vietnam_midnight(
    workshop_client: Client, saved: dict[str, Any]
) -> None:
    # 00:00 giờ VN hôm nay là 17:00 UTC hôm qua: vẫn là phiếu hôm nay.
    made_on(saved["id"], start_of_today())
    assert patch(workshop_client, url(saved), {"note": "a"}).status_code == 200

    made_on(saved["id"], start_of_today() - dt.timedelta(seconds=1))
    assert patch(workshop_client, url(saved), {"note": "b"}).status_code == 403


def test_br05_workshop_forbidden_on_others_receipt(saved: dict[str, Any]) -> None:
    other = User.objects.create_user("xuong2", "pw-xuong2-123", full_name="X2", role=Role.WORKSHOP)
    client = Client()
    client.force_login(other)

    edited = patch(client, url(saved), {"note": "x"})
    cancelled = post(client, url(saved, "/cancel"))

    for response in (edited, cancelled):
        assert response.status_code == 403
        assert response.json()["code"] == "RECEIPT_EDIT_FORBIDDEN"
        assert "do mình lập" in response.json()["message"]
    assert Receipt.objects.get().status == DocumentStatus.SAVED


@pytest.mark.parametrize("reason", [None, "", "   "])
@pytest.mark.parametrize("action", ["patch", "cancel"])
def test_br05_owner_needs_reason_after_day(
    owner_client: Client, saved: dict[str, Any], action: str, reason: str | None
) -> None:
    make_yesterday(saved["id"])
    payload: dict[str, Any] = {} if reason is None else {"reason": reason}

    if action == "patch":
        response = patch(owner_client, url(saved), {"note": "x", **payload})
    else:
        response = post(owner_client, url(saved, "/cancel"), payload)

    assert response.status_code == 400
    assert response.json()["code"] == "REASON_REQUIRED"
    assert response.json()["details"]["rule"] == "BR-05"
    assert Receipt.objects.get().status == DocumentStatus.SAVED


def test_br05_owner_cancels_past_receipt_with_reason(
    owner_client: Client, owner: User, saved: dict[str, Any]
) -> None:
    make_yesterday(saved["id"])

    response = post(owner_client, url(saved, "/cancel"), {"reason": " nhập trùng "})

    assert response.status_code == 200, response.content
    data = response.json()
    assert (data["status"], data["cancel_reason"]) == ("CANCELLED", "nhập trùng")
    assert {row["status"] for row in data["lines"]} == {"CANCELLED"}
    # Huỷ giữ nguyên tổng (công nợ đọc status + total_amount).
    assert (data["total_kg"], data["total_amount"]) == ("30.00", 1_600_000)
    logs = AuditLog.objects.filter(action="CANCEL", user=owner)
    assert sorted(log.entity for log in logs) == ["material_lot", "material_lot", "receipt"]
    assert {log.reason for log in logs} == {"nhập trùng"}


def test_br05_cancel_today_needs_no_reason_and_no_body(
    workshop_client: Client, saved: dict[str, Any]
) -> None:
    response = workshop_client.post(url(saved, "/cancel"), "", content_type="application/json")

    assert response.status_code == 200, response.content
    assert not MaterialLot.objects.exclude(status=LotStatus.CANCELLED).exists()


def test_br05_cancelled_receipt_cannot_change_or_print(
    owner_client: Client, saved: dict[str, Any]
) -> None:
    assert post(owner_client, url(saved, "/cancel")).status_code == 200

    for response in (
        post(owner_client, url(saved, "/cancel")),
        patch(owner_client, url(saved), {"note": "x"}),
        owner_client.get(url(saved, "/print")),
    ):
        assert (response.status_code, response.json()["code"]) == (409, "RECEIPT_CANCELLED")


@pytest.mark.parametrize("status", [LotStatus.RESERVED, LotStatus.USED, LotStatus.SOLD])
@pytest.mark.parametrize("action", ["patch", "cancel"])
def test_br05_lot_not_in_stock_blocks_change(
    owner_client: Client, saved: dict[str, Any], status: LotStatus, action: str
) -> None:
    busy = saved["lines"][1]
    MaterialLot.objects.filter(pk=busy["id"]).update(status=status)

    if action == "patch":
        response = patch(owner_client, url(saved), {"note": "x"})
    else:
        response = post(owner_client, url(saved, "/cancel"))

    assert response.status_code == 409
    assert response.json()["code"] == "LOT_NOT_IN_STOCK"
    assert response.json()["details"] == {"rule": "BR-05", "lot_code": busy["code"]}
    assert busy["code"] in response.json()["message"]
    assert Receipt.objects.get().status == DocumentStatus.SAVED
    assert MaterialLot.objects.get(pk=saved["lines"][0]["id"]).status == LotStatus.IN_STOCK


def test_br05_cancel_locks_receipt_then_lots(workshop: User, saved: dict[str, Any]) -> None:
    with CaptureQueriesContext(connection) as queries:
        service.cancel_receipt(receipt_id=saved["id"], reason=None, actor=workshop)

    locked = [q["sql"] for q in queries.captured_queries if "FOR UPDATE" in q["sql"]]
    assert [sql.split(' FROM "')[1].split('"')[0] for sql in locked] == [
        "receipt",
        "material_lot",
    ]


@pytest.mark.parametrize("payload", [{"lines": []}, {"lines": None}, {"plot_id": None}])
def test_patch_rejects_empty_or_null(
    owner_client: Client, saved: dict[str, Any], payload: dict[str, Any]
) -> None:
    response = patch(owner_client, url(saved), payload)

    assert (response.status_code, response.json()["code"]) == (400, "VALIDATION_ERROR")


def test_patch_rejects_foreign_or_repeated_line_id(
    owner_client: Client,
    saved: dict[str, Any],
    controlled_supplier: Supplier,
    vq_grade: Grade,
) -> None:
    other = created(owner_client, body(controlled_supplier, line(vq_grade)))
    first = saved["lines"][0]

    foreign = patch(owner_client, url(saved), {"lines": [edit_line(other["lines"][0])]})
    twice = patch(owner_client, url(saved), {"lines": [edit_line(first), edit_line(first)]})

    assert foreign.json()["code"] == "LINE_NOT_FOUND"
    assert twice.json()["code"] == "LINE_NOT_FOUND"
    assert not MaterialLot.objects.filter(status=LotStatus.CANCELLED).exists()


def test_patch_failure_rolls_back_everything(
    owner_client: Client, saved: dict[str, Any], qv_grade: Grade
) -> None:
    first = saved["lines"][0]
    wrong = {"material_id": first["material_id"], "grade_id": qv_grade.pk, "weight_kg": "1"}
    before = AuditLog.objects.count()

    response = patch(owner_client, url(saved), {"lines": [edit_line(first, weight_kg="99"), wrong]})

    assert response.json()["code"] == "GRADE_INVALID"
    assert [str(lot.weight_kg) for lot in MaterialLot.objects.order_by("line_no")] == [
        "10.00",
        "20.00",
    ]
    assert AuditLog.objects.count() == before


def test_patch_unknown_receipt_is_404(owner_client: Client) -> None:
    assert patch(owner_client, f"{RECEIPTS}/999999", {"note": "x"}).status_code == 404
    assert post(owner_client, f"{RECEIPTS}/999999/cancel").status_code == 404
