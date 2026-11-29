"""Hàm gọi API và dựng dữ liệu cho test phiếu nhập; fixture nền ở `operations/tests/conftest.py`."""

from __future__ import annotations

import datetime as dt
from typing import Any

import pytest
from django.test import Client

from accounts.models import User
from catalog.models import Grade, Plot, Price, Supplier
from core.timeutil import VN_TZ, today_vn
from operations.models import Receipt

RECEIPTS = "/api/v1/receipts"
LOTS = "/api/v1/material-lots"
PRICE_KEYS = {"unit_price", "amount", "total_amount", "buy_price", "sell_price", "input_cost"}


def post(client: Client, url: str, payload: dict[str, Any] | None = None) -> Any:
    return client.post(url, payload or {}, content_type="application/json")


def patch(client: Client, url: str, payload: dict[str, Any]) -> Any:
    return client.patch(url, payload, content_type="application/json")


def line(grade: Grade, weight: str = "10", **extra: Any) -> dict[str, Any]:
    return {"material_id": grade.material_id, "grade_id": grade.pk, "weight_kg": weight, **extra}


def body(supplier: Supplier, *lines: dict[str, Any], **extra: Any) -> dict[str, Any]:
    return {"supplier_id": supplier.pk, "lines": list(lines), **extra}


def created(client: Client, payload: dict[str, Any]) -> dict[str, Any]:
    response = post(client, RECEIPTS, payload)
    assert response.status_code == 201, response.content
    data: dict[str, Any] = response.json()
    return data


def edit_line(saved: dict[str, Any], **changes: Any) -> dict[str, Any]:
    """Dòng PATCH dựng từ một dòng response (không gửi đơn giá nếu không đổi)."""
    keep = {k: saved[k] for k in ("id", "material_id", "grade_id", "weight_kg")}
    return {**keep, **changes}


def price_keys(data: Any) -> set[str]:
    """Mọi khoá giá xuất hiện ở bất kỳ tầng nào của JSON."""
    found: set[str] = set()
    if isinstance(data, dict):
        found |= PRICE_KEYS & data.keys()
        data = list(data.values())
    if isinstance(data, list):
        for item in data:
            found |= price_keys(item)
    return found


def made_on(receipt_id: int, moment: dt.datetime) -> None:
    """Dời thời điểm lập phiếu (created_at tự điền nên phải sửa thẳng)."""
    Receipt.objects.filter(pk=receipt_id).update(
        created_at=moment, receipt_date=moment.astimezone(VN_TZ).date()
    )


def start_of_today() -> dt.datetime:
    return dt.datetime.combine(today_vn(), dt.time.min, tzinfo=VN_TZ)


def make_yesterday(receipt_id: int) -> None:
    made_on(receipt_id, start_of_today() - dt.timedelta(hours=1))


def set_price(grade: Grade, user: User, buy: int, *, days_ago: int = 0) -> Price:
    price, _ = Price.objects.update_or_create(
        grade=grade,
        price_date=today_vn() - dt.timedelta(days=days_ago),
        defaults={"buy_price": buy, "sell_price": buy + 10_000, "updated_by": user},
    )
    return price


def add_plot(supplier: Supplier, code: str = "D-CQ-001-02", **extra: Any) -> Plot:
    return Plot.objects.create(code=code, supplier=supplier, area=supplier.area, **extra)


@pytest.fixture
def vq_grades(vq_grade: Grade) -> list[Grade]:
    return list(vq_grade.material.grades.order_by("rank"))
