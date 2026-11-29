"""BR-04: đơn giá mặc định theo ngày phiếu, cảnh báo lệch giá, thành tiền làm tròn."""

from __future__ import annotations

from decimal import Decimal
from typing import Any

import pytest
from django.test import Client

from accounts.models import User
from catalog.models import Grade, Supplier
from core.models import Setting
from operations.models import MaterialLot, Receipt
from operations.services.receiving import line_amount
from operations.tests.receiving.conftest import (
    RECEIPTS,
    body,
    created,
    edit_line,
    line,
    make_yesterday,
    patch,
    post,
    set_price,
)

pytestmark = pytest.mark.django_db


def test_br04_default_price_uses_latest_before_receipt_date(
    workshop_client: Client, owner: User, controlled_supplier: Supplier, vq_grade: Grade
) -> None:
    set_price(vq_grade, owner, 40_000, days_ago=10)
    set_price(vq_grade, owner, 42_000, days_ago=3)
    set_price(vq_grade, owner, 99_000, days_ago=-1)  # giá ngày mai không được dùng

    saved = created(workshop_client, body(controlled_supplier, line(vq_grade)))

    assert saved["lines"][0]["unit_price"] == 42_000


def test_br04_no_price_ever_requires_unit_price(
    workshop_client: Client, controlled_supplier: Supplier, vq_grade: Grade
) -> None:
    refused = post(workshop_client, RECEIPTS, body(controlled_supplier, line(vq_grade)))
    saved = created(workshop_client, body(controlled_supplier, line(vq_grade, unit_price=33_000)))

    assert refused.status_code == 400
    assert refused.json()["code"] == "UNIT_PRICE_REQUIRED"
    assert refused.json()["details"]["rule"] == "BR-04"
    assert saved["lines"][0]["unit_price"] == 33_000
    assert saved["warnings"] == []  # không có giá bảng để so
    assert Receipt.objects.count() == 1
    assert saved["code"].endswith("-001")  # lần bị từ chối không đốt số


@pytest.mark.parametrize(
    ("price", "warned"),
    [(48_000, False), (48_001, True), (32_000, False), (31_999, True)],
)
def test_br04_deviation_over_threshold_warns_but_saves(
    workshop_client: Client,
    owner: User,
    controlled_supplier: Supplier,
    vq_grade: Grade,
    price: int,
    warned: bool,
) -> None:
    set_price(vq_grade, owner, 40_000)

    saved = created(workshop_client, body(controlled_supplier, line(vq_grade, unit_price=price)))

    assert saved["lines"][0]["unit_price"] == price
    codes = [(w["code"], w["line_no"]) for w in saved["warnings"]]
    assert codes == ([("PRICE_DEVIATION", 1)] if warned else [])


def test_br04_threshold_comes_from_setting(
    workshop_client: Client, owner: User, controlled_supplier: Supplier, vq_grade: Grade
) -> None:
    set_price(vq_grade, owner, 40_000)
    Setting.objects.update_or_create(key="price_deviation_pct", defaults={"value": 5})

    saved = created(workshop_client, body(controlled_supplier, line(vq_grade, unit_price=43_000)))

    assert [w["code"] for w in saved["warnings"]] == ["PRICE_DEVIATION"]


@pytest.mark.parametrize(
    ("weight", "price", "amount"),
    [("120.5", 45_000, 5_422_500), ("0.01", 50, 1), ("0.05", 50, 3), ("0.01", 49, 0)],
)
def test_br04_amount_rounds_half_up(weight: str, price: int, amount: int) -> None:
    assert line_amount(Decimal(weight), price) == amount


def test_br04_edit_keeps_price_and_new_grade_uses_receipt_date_price(
    owner_client: Client, owner: User, controlled_supplier: Supplier, vq_grades: list[Grade]
) -> None:
    first, second = vq_grades[:2]
    set_price(first, owner, 40_000, days_ago=1)
    set_price(second, owner, 30_000, days_ago=1)
    saved = created(owner_client, body(controlled_supplier, line(first, unit_price=41_000)))
    make_yesterday(saved["id"])
    set_price(first, owner, 90_000)
    set_price(second, owner, 80_000)  # giá hôm nay, sau ngày phiếu
    url = f"{RECEIPTS}/{saved['id']}"

    kept = patch(
        owner_client,
        url,
        {"lines": [edit_line(saved["lines"][0], weight_kg="2")], "reason": "cân lại"},
    )
    regraded = patch(
        owner_client,
        url,
        {"lines": [edit_line(saved["lines"][0], grade_id=second.pk)], "reason": "nhầm hạng"},
    )

    assert kept.json()["lines"][0]["unit_price"] == 41_000
    assert kept.json()["total_amount"] == 82_000
    assert kept.json()["warnings"] == []
    assert regraded.json()["lines"][0]["unit_price"] == 30_000
    assert MaterialLot.objects.get().amount == 300_000


def test_br04_patch_without_lines_gives_no_warning(
    owner_client: Client, owner: User, controlled_supplier: Supplier, vq_grade: Grade
) -> None:
    set_price(vq_grade, owner, 40_000)
    saved = created(owner_client, body(controlled_supplier, line(vq_grade, unit_price=90_000)))

    response = patch(owner_client, f"{RECEIPTS}/{saved['id']}", {"note": "ghi chú"})

    assert response.json()["warnings"] == []


@pytest.mark.parametrize(
    "bad",
    [
        {"weight_kg": "0"},
        {"weight_kg": "-1"},
        {"weight_kg": "1.234"},
        {"weight_kg": "NaN"},
        {"weight_kg": "100000000"},
        {"unit_price": -1},
        {"unit_price": 1_000_000_001},
    ],
)
def test_invalid_numbers_are_rejected(
    owner_client: Client,
    controlled_supplier: Supplier,
    vq_grade: Grade,
    daily_prices: Any,
    bad: dict[str, Any],
) -> None:
    payload = body(controlled_supplier, {**line(vq_grade), **bad})

    response = post(owner_client, RECEIPTS, payload)

    assert (response.status_code, response.json()["code"]) == (400, "VALIDATION_ERROR")
    assert not Receipt.objects.exists()


def test_total_weight_over_column_limit_is_rejected(
    owner_client: Client, controlled_supplier: Supplier, vq_grade: Grade, daily_prices: Any
) -> None:
    big = line(vq_grade, "99999999")

    response = post(owner_client, RECEIPTS, body(controlled_supplier, big, big))

    assert (response.status_code, response.json()["code"]) == (400, "WEIGHT_TOO_LARGE")
    assert not Receipt.objects.exists()
