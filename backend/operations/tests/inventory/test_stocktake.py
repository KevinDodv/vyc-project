"""`POST /stocktakes` (TK mục 6.5, AC-07)."""

from __future__ import annotations

from typing import Any

import pytest
from django.test import Client

from accounts.models import User
from catalog.models import Grade, Supplier
from core.models import AuditLog
from operations.models import LotStatus, MaterialLot
from operations.tests.conftest import make_lot, make_receipt

pytestmark = pytest.mark.django_db

URL = "/api/v1/stocktakes"


@pytest.fixture
def lots(owner: User, controlled_supplier: Supplier, vq_grade: Grade) -> list[MaterialLot]:
    """Đúng 10 lô IN_STOCK."""
    receipt = make_receipt(controlled_supplier, owner)
    return [make_lot(receipt, vq_grade) for _ in range(10)]


def scan(client: Client, codes: list[str]) -> Any:
    response = client.post(URL, {"scanned_codes": codes}, content_type="application/json")
    assert response.status_code == 200, response.content
    return response.json()


def snapshot() -> list[Any]:
    return list(MaterialLot.objects.order_by("pk").values())


@pytest.mark.parametrize("client_name", ["owner_client", "workshop_client"])
def test_ac07_nine_of_ten_scanned(
    request: pytest.FixtureRequest, lots: list[MaterialLot], client_name: str
) -> None:
    client: Client = request.getfixturevalue(client_name)
    lost = lots[4]
    codes = [lot.code for lot in lots if lot != lost]
    before, audits = snapshot(), AuditLog.objects.count()

    result = scan(client, codes)

    # So cả dict: không có khoá giá nào, kể cả với WORKSHOP.
    assert result == {
        "matched": codes,
        "missing": [
            {
                "code": lost.code,
                "material": lost.material.name,
                "grade": lost.grade.name,
                "weight_kg": "10.00",
            }
        ],
        "unexpected": [],
    }
    assert snapshot() == before
    assert AuditLog.objects.count() == audits


@pytest.mark.parametrize(
    "status", [LotStatus.SOLD, LotStatus.CANCELLED, LotStatus.RESERVED, LotStatus.USED]
)
def test_lot_out_of_stock_is_unexpected(
    workshop_client: Client, lots: list[MaterialLot], status: LotStatus
) -> None:
    gone = lots[0]
    MaterialLot.objects.filter(pk=gone.pk).update(status=status)

    result = scan(workshop_client, [lot.code for lot in lots])

    assert result["unexpected"] == [{"code": gone.code, "reason": status.value}]
    assert result["missing"] == []
    assert len(result["matched"]) == 9


def test_lot_out_of_stock_not_scanned_is_not_missing(
    workshop_client: Client, lots: list[MaterialLot]
) -> None:
    MaterialLot.objects.filter(pk=lots[0].pk).update(status=LotStatus.SOLD)

    result = scan(workshop_client, [lot.code for lot in lots[1:]])

    assert result["missing"] == result["unexpected"] == []


def test_unknown_code_is_not_found(workshop_client: Client, lots: list[MaterialLot]) -> None:
    result = scan(workshop_client, ["nl-2611-9999", lots[0].code])

    assert result["unexpected"] == [{"code": "NL-2611-9999", "reason": "NOT_FOUND"}]
    assert result["matched"] == [lots[0].code]
    assert [item["code"] for item in result["missing"]] == [lot.code for lot in lots[1:]]


def test_codes_are_normalized_and_deduplicated(
    workshop_client: Client, lots: list[MaterialLot]
) -> None:
    code = lots[0].code
    spaced = f" {code[:3].lower()} \t{code[3:].lower()}\n"

    result = scan(workshop_client, [spaced, code, "", "   ", "x\x00y", "X Y"])

    assert result["matched"] == [code]
    assert result["unexpected"] == [{"code": "XY", "reason": "NOT_FOUND"}]
    assert len(result["missing"]) == 9


def test_nothing_scanned_reports_all_missing(
    workshop_client: Client, lots: list[MaterialLot]
) -> None:
    result = scan(workshop_client, [])

    assert [item["code"] for item in result["missing"]] == [lot.code for lot in lots]
    assert result["matched"] == result["unexpected"] == []


@pytest.mark.parametrize(
    "payload", [{}, {"scanned_codes": ["A" * 101]}, {"scanned_codes": ["A"] * 5001}]
)
def test_rejects_invalid_body(workshop_client: Client, payload: dict[str, Any]) -> None:
    response = workshop_client.post(URL, payload, content_type="application/json")

    assert response.status_code == 400, response.content
    assert response.json()["code"] == "VALIDATION_ERROR"


def test_anonymous_gets_401(client: Client, db: None) -> None:
    response = client.post(URL, {"scanned_codes": []}, content_type="application/json")

    assert response.status_code == 401
