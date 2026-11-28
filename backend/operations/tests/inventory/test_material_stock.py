"""`GET /inventory/materials` (TK mục 6.5) và ẩn giá với WORKSHOP (AC-06)."""

from __future__ import annotations

import datetime as dt
from decimal import Decimal
from typing import Any

import pytest
from django.test import Client

from accounts.models import User
from catalog.models import ActiveStatus, Grade, Supplier
from core.timeutil import today_vn
from operations.models import LotStatus
from operations.tests.conftest import make_lot, make_receipt

pytestmark = pytest.mark.django_db

URL = "/api/v1/inventory/materials"
ROW_KEYS = {
    "material_id",
    "material_name",
    "grade_id",
    "grade_name",
    "lot_count",
    "weight_kg",
    "oldest_receipt_date",
    "controlled",
    "general",
}
CELL_KEYS = {"lot_count", "weight_kg", "oldest_receipt_date"}


@pytest.fixture
def stock(owner: User, controlled_supplier: Supplier, trader: Supplier, vq_grade: Grade) -> None:
    """VQ loại 1: 2 lô kiểm soát (một cũ), 1 lô chung; kèm lô đã bán, đã huỷ, đã dùng."""
    old = make_receipt(controlled_supplier, owner, receipt_date=today_vn() - dt.timedelta(days=3))
    new = make_receipt(controlled_supplier, owner)
    general = make_receipt(trader, owner)
    make_lot(old, vq_grade, weight_kg=Decimal("100.50"), amount=6_030_000)
    make_lot(new, vq_grade, weight_kg=Decimal("20.00"), amount=1_200_000)
    make_lot(general, vq_grade, weight_kg=Decimal("7.25"), amount=435_000)
    for status in (LotStatus.SOLD, LotStatus.CANCELLED, LotStatus.USED):
        make_lot(old, vq_grade, status=status)


def get(client: Client) -> Any:
    response = client.get(URL)
    assert response.status_code == 200, response.content
    return response.json()


def row_of(data: Any, grade: Grade) -> Any:
    return next(row for row in data["rows"] if row["grade_id"] == grade.pk)


def test_in_stock_lots_split_by_stream(owner_client: Client, stock: None, vq_grade: Grade) -> None:
    row = row_of(get(owner_client), vq_grade)
    old = (today_vn() - dt.timedelta(days=3)).isoformat()

    assert row["controlled"] == {
        "lot_count": 2,
        "weight_kg": "120.50",
        "oldest_receipt_date": old,
        "total_amount": 7_230_000,
    }
    assert row["general"] == {
        "lot_count": 1,
        "weight_kg": "7.25",
        "oldest_receipt_date": today_vn().isoformat(),
        "total_amount": 435_000,
    }
    assert (row["lot_count"], row["weight_kg"]) == (3, "127.75")
    assert (row["oldest_receipt_date"], row["total_amount"]) == (old, 7_665_000)


def test_every_active_grade_has_a_row(owner_client: Client, stock: None, qv_grade: Grade) -> None:
    data = get(owner_client)

    expected = list(
        Grade.objects.order_by("material__sort_order", "material_id", "rank").values_list(
            "pk", flat=True
        )
    )
    assert [row["grade_id"] for row in data["rows"]] == expected
    empty = row_of(data, qv_grade)
    assert empty["lot_count"] == 0
    assert empty["weight_kg"] == "0.00"
    assert empty["oldest_receipt_date"] is None
    assert empty["controlled"]["lot_count"] == empty["general"]["lot_count"] == 0


def test_inactive_grade_shown_only_while_stocked(
    owner_client: Client, stock: None, vq_grade: Grade, qv_grade: Grade
) -> None:
    Grade.objects.filter(pk__in=[vq_grade.pk, qv_grade.pk]).update(status=ActiveStatus.INACTIVE)

    ids = {row["grade_id"] for row in get(owner_client)["rows"]}

    assert vq_grade.pk in ids
    assert qv_grade.pk not in ids


def test_reserved_is_separate_line(
    owner_client: Client, owner: User, controlled_supplier: Supplier, vq_grade: Grade
) -> None:
    assert get(owner_client)["reserved"] == {"lot_count": 0, "weight_kg": "0.00"}
    receipt = make_receipt(controlled_supplier, owner)
    make_lot(receipt, vq_grade, status=LotStatus.RESERVED, weight_kg=Decimal("22.50"))

    data = get(owner_client)

    assert data["reserved"] == {"lot_count": 1, "weight_kg": "22.50"}
    assert row_of(data, vq_grade)["lot_count"] == 0


def test_ws_no_price_inventory(workshop_client: Client, stock: None, vq_grade: Grade) -> None:
    """AC-06: báo cáo tồn kho của WORKSHOP không có khoá giá nào (so đúng tập khoá)."""
    data = get(workshop_client)

    assert set(data) == {"rows", "reserved"}
    assert set(data["reserved"]) == {"lot_count", "weight_kg"}
    for row in data["rows"]:
        assert set(row) == ROW_KEYS
        assert set(row["controlled"]) == set(row["general"]) == CELL_KEYS
    assert row_of(data, vq_grade)["weight_kg"] == "127.75"


def test_owner_keys_add_only_purchase_total(owner_client: Client, stock: None) -> None:
    data = get(owner_client)

    assert set(data["reserved"]) == {"lot_count", "weight_kg"}
    for row in data["rows"]:
        assert set(row) == ROW_KEYS | {"total_amount"}
        assert set(row["controlled"]) == set(row["general"]) == CELL_KEYS | {"total_amount"}


def test_anonymous_gets_401(client: Client, db: None) -> None:
    assert client.get(URL).status_code == 401
