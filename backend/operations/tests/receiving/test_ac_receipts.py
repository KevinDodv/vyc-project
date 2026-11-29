"""Tiêu chí nghiệm thu AC-01..AC-05 (TK mục 12), chạy qua API."""

from __future__ import annotations

from typing import Any

import pytest
from django.test import Client

from accounts.models import User
from catalog.models import Area, Grade, Plot, Supplier
from core.timeutil import period_yymm, period_yymmdd, today_vn
from operations.models import LotStatus, MaterialLot, Receipt
from operations.tests.receiving.conftest import (
    LOTS,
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


def test_ac01_one_line_receipt_from_controlled_farmer(
    workshop_client: Client,
    owner: User,
    controlled_supplier: Supplier,
    plot: Plot,
    vq_grade: Grade,
) -> None:
    set_price(vq_grade, owner, 45_000)

    saved = created(workshop_client, body(controlled_supplier, line(vq_grade, "120.5")))

    today = today_vn()
    assert saved["code"] == f"PN-{period_yymmdd(today)}-001"
    assert saved["total_kg"] == "120.50"
    assert saved["total_amount"] == 5_422_500
    assert saved["warnings"] == []
    [row] = saved["lines"]
    assert row["code"] == f"NL-{period_yymm(today)}-0001"
    assert row["weight_kg"] == "120.50"
    assert (row["unit_price"], row["amount"]) == (45_000, 5_422_500)
    assert (row["status"], row["stream"], row["plot_id"]) == ("IN_STOCK", "CONTROLLED", plot.pk)
    assert Receipt.objects.count() == 1
    assert MaterialLot.objects.get().status == LotStatus.IN_STOCK

    printed = workshop_client.get(f"{RECEIPTS}/{saved['id']}/print").json()
    assert printed["receipt"]["code"] == saved["code"]
    assert printed["receipt"]["total_amount"] == 5_422_500  # phiếu đang lập: có tiền
    assert printed["labels"] == [
        {
            "code": row["code"],
            "material_name": vq_grade.material.name,
            "grade_name": vq_grade.name,
            "weight_kg": "120.50",
            "receipt_date": today.isoformat(),
            "supplier_name": controlled_supplier.name,
            "stream": "CONTROLLED",
        }
    ]


def test_ac02_three_grades_three_lots(
    workshop_client: Client,
    controlled_supplier: Supplier,
    vq_grades: list[Grade],
    daily_prices: Any,
) -> None:
    lines = [line(g, w) for g, w in zip(vq_grades, ["10", "20.25", "30"], strict=True)]

    saved = created(workshop_client, body(controlled_supplier, *lines))

    assert [row["grade_id"] for row in saved["lines"]] == [g.pk for g in vq_grades]
    assert len({row["code"] for row in saved["lines"]}) == 3
    assert saved["total_kg"] == "60.25"
    assert saved["total_amount"] == 10 * 60_000 + 1_012_500 + 30 * 40_000
    for grade, weight in zip(vq_grades, ["10.00", "20.25", "30.00"], strict=True):
        stock = workshop_client.get(f"{LOTS}?status=IN_STOCK&grade_id={grade.pk}").json()
        assert [row["weight_kg"] for row in stock] == [weight]


def test_ac03_trader_lot_is_general_on_label(
    workshop_client: Client, trader: Supplier, vq_grade: Grade, daily_prices: Any
) -> None:
    saved = created(workshop_client, body(trader, line(vq_grade)))

    assert saved["lines"][0]["stream"] == "GENERAL"
    assert saved["plot_id"] is None
    printed = workshop_client.get(f"{RECEIPTS}/{saved['id']}/print").json()
    assert [label["stream"] for label in printed["labels"]] == ["GENERAL"]


def test_ac04_quick_added_supplier_is_general_and_pending(
    workshop_client: Client,
    owner_client: Client,
    village: Area,
    vq_grade: Grade,
    daily_prices: Any,
) -> None:
    quick = post(
        workshop_client,
        "/api/v1/suppliers",
        {"name": "Lý Văn C", "kind": "FARMER", "area_id": village.pk},
    )
    assert quick.status_code == 201, quick.content
    supplier = Supplier.objects.get(pk=quick.json()["id"])

    saved = created(workshop_client, body(supplier, line(vq_grade)))

    assert saved["lines"][0]["stream"] == "GENERAL"
    pending = owner_client.get("/api/v1/suppliers?approved=false").json()
    assert pending["total"] == 1


def test_ac05_workshop_cannot_edit_yesterdays_receipt(
    workshop_client: Client, controlled_supplier: Supplier, vq_grade: Grade, daily_prices: Any
) -> None:
    saved = created(workshop_client, body(controlled_supplier, line(vq_grade)))
    make_yesterday(saved["id"])

    response = patch(
        workshop_client,
        f"{RECEIPTS}/{saved['id']}",
        {"lines": [edit_line(saved["lines"][0], weight_kg="11")]},
    )

    assert response.status_code == 403
    assert response.json()["code"] == "RECEIPT_EDIT_FORBIDDEN"
    assert response.json()["message"] == "Chỉ chủ doanh nghiệp được sửa phiếu ngày trước"
    assert MaterialLot.objects.get().weight_kg == 10
