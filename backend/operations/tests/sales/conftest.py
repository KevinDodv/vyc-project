"""Hàm gọi API và dựng dữ liệu cho test phiếu xuất; fixture nền ở `operations/tests/conftest.py`."""

from __future__ import annotations

import datetime as dt
from decimal import Decimal
from typing import Any

import pytest
from django.test import Client

from accounts.models import User
from catalog.models import Customer, CustomerKind, Grade, Supplier
from core.timeutil import VN_TZ, today_vn
from operations.models import Issue, MaterialLot
from operations.tests.conftest import make_lot, make_receipt

ISSUES = "/api/v1/issues"
SECRET_KEYS = {
    "unit_price",
    "amount",
    "total_amount",
    "buy_price",
    "sell_price",
    "bought_weight_kg",
    "sell_ratio_pct",
}


def post(client: Client, url: str, payload: dict[str, Any] | None = None) -> Any:
    return client.post(url, payload or {}, content_type="application/json")


def line(grade: Grade, *lots: MaterialLot, weight: str = "10", **extra: Any) -> dict[str, Any]:
    return {
        "material_id": grade.material_id,
        "grade_id": grade.pk,
        "weight_kg": weight,
        "lot_codes": [lot.code for lot in lots],
        **extra,
    }


def body(customer: Customer, *lines: dict[str, Any], **extra: Any) -> dict[str, Any]:
    return {"kind": "DRY_CINNAMON", "customer_id": customer.pk, "lines": list(lines), **extra}


def created(client: Client, payload: dict[str, Any]) -> dict[str, Any]:
    response = post(client, ISSUES, payload)
    assert response.status_code == 201, response.content
    data: dict[str, Any] = response.json()
    return data


def secret_keys(data: Any) -> set[str]:
    """Mọi khoá giá, tỷ lệ xuất hiện ở bất kỳ tầng nào của JSON."""
    found: set[str] = set()
    if isinstance(data, dict):
        found |= SECRET_KEYS & data.keys()
        data = list(data.values())
    if isinstance(data, list):
        for item in data:
            found |= secret_keys(item)
    return found


def make_yesterday(issue_id: int) -> None:
    """Dời phiếu về trước 0 giờ hôm nay (created_at tự điền nên phải sửa thẳng)."""
    moment = dt.datetime.combine(today_vn(), dt.time.min, tzinfo=VN_TZ) - dt.timedelta(hours=1)
    Issue.objects.filter(pk=issue_id).update(created_at=moment, issue_date=moment.date())


@pytest.fixture
def customer(db: None) -> Customer:
    return Customer.objects.create(
        code="KH-9001", name="Công ty Xuất khẩu C", kind=CustomerKind.EXPORTER
    )


@pytest.fixture
def grade2(vq_grade: Grade) -> Grade:
    return vq_grade.material.grades.get(rank=2)


@pytest.fixture
def lots(trader: Supplier, workshop: User, vq_grade: Grade, grade2: Grade) -> list[MaterialLot]:
    """Ba lô VQ trong kho: loại 2 (1.250 kg), loại 2 (100 kg), loại 1 (50 kg)."""
    receipt = make_receipt(trader, workshop)
    return [
        make_lot(receipt, grade2, weight_kg=Decimal("1250.00")),
        make_lot(receipt, grade2, weight_kg=Decimal("100.00")),
        make_lot(receipt, vq_grade, weight_kg=Decimal("50.00")),
    ]
