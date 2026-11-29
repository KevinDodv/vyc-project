"""Lập phiếu: một giao dịch, mã BR-20, audit_log BR-19, kiểm danh mục, khoá cho BR-21."""

from __future__ import annotations

from decimal import Decimal
from typing import Any

import pytest
from django.db import connection
from django.test import Client
from django.test.utils import CaptureQueriesContext

from accounts.models import User
from catalog.models import ActiveStatus, Grade, Supplier
from core.models import AuditLog
from core.timeutil import period_yymm, period_yymmdd, today_vn
from operations.models import MaterialLot, Receipt
from operations.services import receiving as service
from operations.tests.receiving.conftest import (
    RECEIPTS,
    body,
    created,
    edit_line,
    line,
    make_yesterday,
    patch,
    post,
)

pytestmark = pytest.mark.django_db


def test_br20_codes_run_across_receipts(
    owner_client: Client, controlled_supplier: Supplier, vq_grade: Grade, daily_prices: Any
) -> None:
    first = created(owner_client, body(controlled_supplier, line(vq_grade), line(vq_grade)))
    second = created(owner_client, body(controlled_supplier, line(vq_grade)))

    day, month = period_yymmdd(today_vn()), period_yymm(today_vn())
    assert [first["code"], second["code"]] == [f"PN-{day}-001", f"PN-{day}-002"]
    assert [row["code"] for row in first["lines"] + second["lines"]] == [
        f"NL-{month}-{n:04d}" for n in (1, 2, 3)
    ]


def test_br19_create_logs_receipt_and_each_lot(
    workshop_client: Client,
    workshop: User,
    controlled_supplier: Supplier,
    vq_grade: Grade,
    daily_prices: Any,
) -> None:
    saved = created(workshop_client, body(controlled_supplier, line(vq_grade, "1.5")))

    logs = {log.entity: log for log in AuditLog.objects.all()}
    assert sorted(logs) == ["material_lot", "receipt"]
    assert all(log.action == "CREATE" and log.user_id == workshop.pk for log in logs.values())
    assert logs["receipt"].after is not None
    assert logs["receipt"].after["code"] == saved["code"]
    assert logs["material_lot"].after is not None
    assert logs["material_lot"].after["weight_kg"] == "1.50"


def test_br19_update_logs_before_after_only_for_changes(
    owner_client: Client, controlled_supplier: Supplier, vq_grade: Grade, daily_prices: Any
) -> None:
    saved = created(owner_client, body(controlled_supplier, line(vq_grade), line(vq_grade)))
    url = f"{RECEIPTS}/{saved['id']}"
    first, second = saved["lines"]
    AuditLog.objects.all().delete()

    same = patch(
        owner_client,
        url,
        {"lines": [edit_line(first, weight_kg="10"), edit_line(second)], "note": ""},
    )
    assert same.status_code == 200, same.content
    assert not AuditLog.objects.exists()

    patch(owner_client, url, {"lines": [edit_line(first, weight_kg="11"), edit_line(second)]})

    logs = {log.entity: log for log in AuditLog.objects.all()}
    assert AuditLog.objects.count() == 2
    assert logs["material_lot"].entity_id == first["id"]
    assert logs["material_lot"].before is not None
    assert logs["material_lot"].after is not None
    assert logs["material_lot"].before["weight_kg"] == "10.00"
    assert logs["material_lot"].after["weight_kg"] == "11.00"
    assert logs["receipt"].before is not None
    assert logs["receipt"].before["total_kg"] == "20.00"


def test_create_failing_midway_saves_nothing(
    owner_client: Client,
    controlled_supplier: Supplier,
    vq_grade: Grade,
    daily_prices: Any,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    real = service._save_new_lot
    calls: list[int] = []

    def boom(*args: Any, **kwargs: Any) -> None:
        calls.append(1)
        if len(calls) == 2:
            raise RuntimeError("hỏng giữa chừng")
        real(*args, **kwargs)

    monkeypatch.setattr(service, "_save_new_lot", boom)
    owner_client.raise_request_exception = False

    response = post(
        owner_client, RECEIPTS, body(controlled_supplier, line(vq_grade), line(vq_grade))
    )

    assert response.status_code == 500
    assert not Receipt.objects.exists()
    assert not MaterialLot.objects.exists()
    assert not AuditLog.objects.exists()


@pytest.mark.parametrize("case", ["inactive", "missing"])
def test_supplier_must_be_active(
    owner_client: Client,
    controlled_supplier: Supplier,
    vq_grade: Grade,
    daily_prices: Any,
    case: str,
) -> None:
    payload = body(controlled_supplier, line(vq_grade))
    if case == "inactive":
        controlled_supplier.status = ActiveStatus.INACTIVE
        controlled_supplier.save()
    else:
        payload["supplier_id"] = 999999

    response = post(owner_client, RECEIPTS, payload)

    assert (response.status_code, response.json()["code"]) == (400, "SUPPLIER_INVALID")


@pytest.mark.parametrize("case", ["wrong_material", "inactive_grade", "inactive_material"])
def test_grade_must_belong_and_be_active(
    owner_client: Client,
    controlled_supplier: Supplier,
    vq_grade: Grade,
    qv_grade: Grade,
    daily_prices: Any,
    case: str,
) -> None:
    row = line(vq_grade)
    if case == "wrong_material":
        row["grade_id"] = qv_grade.pk
    elif case == "inactive_grade":
        Grade.objects.filter(pk=vq_grade.pk).update(status=ActiveStatus.INACTIVE)
    else:
        material = vq_grade.material
        material.status = ActiveStatus.INACTIVE
        material.save()

    response = post(owner_client, RECEIPTS, body(controlled_supplier, row))

    assert (response.status_code, response.json()["code"]) == (400, "GRADE_INVALID")
    assert not Receipt.objects.exists()


@pytest.mark.parametrize("lines", [[], None])
def test_receipt_needs_a_line(
    owner_client: Client, controlled_supplier: Supplier, lines: list[Any] | None
) -> None:
    payload: dict[str, Any] = {"supplier_id": controlled_supplier.pk}
    if lines is not None:
        payload["lines"] = lines

    response = post(owner_client, RECEIPTS, payload)

    assert (response.status_code, response.json()["code"]) == (400, "VALIDATION_ERROR")


def test_br21_receipt_locks_supplier_material_and_grade(
    workshop: User, controlled_supplier: Supplier, vq_grade: Grade, daily_prices: Any
) -> None:
    data = service.ReceiptCreate(
        supplier_id=controlled_supplier.pk,
        lines=[service.LineInput(vq_grade.material_id, vq_grade.pk, Decimal("1"))],
    )

    with CaptureQueriesContext(connection) as queries:
        service.create_receipt(data=data, actor=workshop)

    locked = [q["sql"] for q in queries.captured_queries if "FOR UPDATE" in q["sql"]]
    tables = [sql.split(' FROM "')[1].split('"')[0] for sql in locked]
    assert tables == ["supplier", "material", "grade"]


def test_list_filters_and_paginates_newest_first(
    owner_client: Client,
    controlled_supplier: Supplier,
    trader: Supplier,
    vq_grade: Grade,
    daily_prices: Any,
) -> None:
    old = created(owner_client, body(controlled_supplier, line(vq_grade)))
    new = created(owner_client, body(trader, line(vq_grade)))
    make_yesterday(old["id"])
    today = today_vn().isoformat()
    old_date = Receipt.objects.get(pk=old["id"]).receipt_date.isoformat()

    def ids(query: str) -> list[int]:
        response = owner_client.get(f"{RECEIPTS}{query}")
        assert response.status_code == 200, response.content
        return [row["id"] for row in response.json()["items"]]

    assert ids("") == [new["id"], old["id"]]
    assert ids(f"?from={today}") == [new["id"]]
    assert ids(f"?to={old_date}") == [old["id"]]
    assert ids(f"?supplier_id={controlled_supplier.pk}") == [old["id"]]
    assert ids("?page=2&page_size=1") == [old["id"]]
    assert owner_client.get(f"{RECEIPTS}?page_size=1").json()["total"] == 2
    assert owner_client.get(f"{RECEIPTS}?from=abc").status_code == 400
