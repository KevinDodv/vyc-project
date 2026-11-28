"""AC-06 và hợp đồng API phiếu xuất quế khô (TK mục 6.3, 9, 12), chạy qua API."""

from __future__ import annotations

from typing import Any

import pytest
from django.test import Client

from catalog.models import ActiveStatus, Customer, CustomerKind, Grade, Price
from core.models import AuditLog
from core.timeutil import period_yymmdd, today_vn
from operations.models import Issue, IssueLine, LotStatus, MaterialLot
from operations.tests.sales.conftest import (
    ISSUES,
    body,
    created,
    line,
    make_yesterday,
    post,
    secret_keys,
)

pytestmark = pytest.mark.django_db


def test_ac06_sell_dry_cinnamon_by_grade_and_weight(
    owner_client: Client,
    workshop_client: Client,
    customer: Customer,
    grade2: Grade,
    lots: list[MaterialLot],
    daily_prices: list[Price],
) -> None:
    first = lots[0]  # 1.250 kg, GENERAL

    saved = created(workshop_client, body(customer, line(grade2, first, weight="1180")))

    assert saved["code"] == f"PX-{period_yymmdd(today_vn())}-001"
    assert (saved["kind"], saved["channel"], saved["status"]) == (
        "DRY_CINNAMON",
        "EXPORTER",
        "SAVED",
    )
    first.refresh_from_db()
    assert first.status == LotStatus.SOLD
    assert first.issue_line_id == saved["lines"][0]["id"]
    assert saved["lines"][0]["weight_kg"] == "1180.00"
    assert saved["total_kg"] == "1180.00"

    seen = owner_client.get(f"{ISSUES}/{saved['id']}").json()
    [row] = seen["lines"]
    assert (row["bought_weight_kg"], row["sell_ratio_pct"]) == ("1250.00", "94.4")
    assert (row["unit_price"], row["amount"]) == (63_000, 74_340_000)
    assert seen["total_amount"] == 74_340_000

    stock = workshop_client.get("/api/v1/inventory/materials")
    assert stock.status_code == 200
    assert secret_keys(stock.json()) == set()


def test_ws_no_price_issues_except_own_draft(
    owner_client: Client,
    workshop_client: Client,
    customer: Customer,
    grade2: Grade,
    lots: list[MaterialLot],
    daily_prices: list[Price],
) -> None:
    own = created(workshop_client, body(customer, line(grade2, lots[0])))
    others = created(owner_client, body(customer, line(grade2, lots[1])))
    assert {"unit_price", "amount", "total_amount", "sell_ratio_pct"} <= secret_keys(own)

    for url in (f"{ISSUES}/{own['id']}", f"{ISSUES}/{own['id']}/print"):
        assert "sell_ratio_pct" in secret_keys(workshop_client.get(url).json())
    for url in (ISSUES, f"{ISSUES}/{others['id']}", f"{ISSUES}/{others['id']}/print"):
        response = workshop_client.get(url)
        assert response.status_code == 200
        assert secret_keys(response.json()) == set(), url
    assert "sell_ratio_pct" in secret_keys(owner_client.get(ISSUES).json())

    make_yesterday(own["id"])
    assert secret_keys(workshop_client.get(f"{ISSUES}/{own['id']}").json()) == set()


def test_other_grade_is_allowed_and_flagged(
    owner_client: Client,
    customer: Customer,
    grade2: Grade,
    lots: list[MaterialLot],
    daily_prices: list[Price],
) -> None:
    saved = created(owner_client, body(customer, line(grade2, lots[2], lots[1], weight="140")))

    [row] = saved["lines"]
    flags = {lot["code"]: lot["graded_from"] for lot in row["lots"]}
    assert flags == {lots[2].code: 1, lots[1].code: None}
    assert (row["bought_weight_kg"], row["sell_ratio_pct"]) == ("150.00", "93.3")
    assert row["unit_price"] == 63_000  # giá của loại bán, không phải loại lúc mua


@pytest.mark.parametrize(
    ("kind", "channel"),
    [
        (CustomerKind.EXPORTER, "EXPORTER"),
        (CustomerKind.AGENT, "AGENT"),
        (CustomerKind.CORPORATE, "CORPORATE"),
        (CustomerKind.RETAIL, "DIRECT"),
        (CustomerKind.MARKETPLACE, "OTHER"),
    ],
)
def test_default_channel_follows_customer_kind(
    owner_client: Client,
    customer: Customer,
    grade2: Grade,
    lots: list[MaterialLot],
    daily_prices: list[Price],
    kind: str,
    channel: str,
) -> None:
    Customer.objects.filter(pk=customer.pk).update(kind=kind)

    saved = created(owner_client, body(customer, line(grade2, lots[0])))

    assert saved["channel"] == channel


def test_explicit_channel_price_and_lowercase_code(
    owner_client: Client, customer: Customer, grade2: Grade, lots: list[MaterialLot]
) -> None:
    item = line(grade2, lots[0], weight="1.5", unit_price=70_001)
    item["lot_codes"] = [f"  {lots[0].code.lower()} "]

    saved = created(owner_client, body(customer, item, channel="SHOPEE"))

    assert saved["channel"] == "SHOPEE"
    assert saved["lines"][0]["amount"] == 105_002  # 105.001,5 làm tròn lên


@pytest.mark.parametrize("sell_price", [None, 0])
def test_unit_price_required_without_sell_price(
    owner_client: Client,
    customer: Customer,
    grade2: Grade,
    lots: list[MaterialLot],
    daily_prices: list[Price],
    sell_price: int | None,
) -> None:
    prices = Price.objects.filter(grade=grade2)
    if sell_price is None:
        prices.delete()
    else:
        prices.update(sell_price=sell_price)

    response = post(owner_client, ISSUES, body(customer, line(grade2, lots[0])))

    assert response.status_code == 400
    assert response.json()["code"] == "UNIT_PRICE_REQUIRED"
    assert not Issue.objects.exists()


def test_product_kind_is_not_supported_yet(owner_client: Client, customer: Customer) -> None:
    payload = {"kind": "PRODUCT", "customer_id": customer.pk, "serial_codes": ["S1"]}

    response = post(owner_client, ISSUES, payload)

    assert response.status_code == 400
    assert response.json()["message"] == "Chưa hỗ trợ đơn hàng thành phẩm"


@pytest.mark.parametrize(
    ("change", "code"),
    [
        ({"lot_codes": []}, "LOT_REQUIRED"),
        ({"lot_codes": ["NL-0000-0000"]}, "LOT_NOT_FOUND"),
        ({"grade_id": 999_999}, "GRADE_INVALID"),
        ({"weight_kg": "0"}, "VALIDATION_ERROR"),
        ({"unit_price": -1}, "VALIDATION_ERROR"),
    ],
)
def test_bad_line_is_rejected_and_nothing_is_saved(
    owner_client: Client,
    customer: Customer,
    grade2: Grade,
    lots: list[MaterialLot],
    daily_prices: list[Price],
    change: dict[str, Any],
    code: str,
) -> None:
    good = line(grade2, lots[0])
    bad = {**line(grade2, lots[1]), **change}

    response = post(owner_client, ISSUES, body(customer, good, bad))

    assert response.status_code == 400
    assert response.json()["code"] == code
    assert not Issue.objects.exists()
    assert not IssueLine.objects.exists()
    assert not MaterialLot.objects.exclude(status=LotStatus.IN_STOCK).exists()


def test_lot_of_another_material_is_rejected(
    owner_client: Client,
    customer: Customer,
    qv_grade: Grade,
    lots: list[MaterialLot],
    daily_prices: list[Price],
) -> None:
    response = post(owner_client, ISSUES, body(customer, line(qv_grade, lots[0])))

    assert response.status_code == 400
    assert response.json()["code"] == "LOT_MATERIAL_MISMATCH"


def test_empty_issue_and_inactive_customer_are_rejected(
    owner_client: Client, customer: Customer, grade2: Grade, lots: list[MaterialLot]
) -> None:
    assert post(owner_client, ISSUES, body(customer)).json()["code"] == "ISSUE_EMPTY"
    Customer.objects.filter(pk=customer.pk).update(status=ActiveStatus.INACTIVE)

    response = post(owner_client, ISSUES, body(customer, line(grade2, lots[0], unit_price=1)))

    assert response.json()["code"] == "CUSTOMER_INVALID"


def test_list_filters_and_pagination(
    owner_client: Client,
    customer: Customer,
    grade2: Grade,
    lots: list[MaterialLot],
    daily_prices: list[Price],
) -> None:
    other = Customer.objects.create(code="KH-9002", name="Đại lý D", kind=CustomerKind.AGENT)
    old = created(owner_client, body(customer, line(grade2, lots[0])))
    new = created(owner_client, body(other, line(grade2, lots[1])))
    make_yesterday(old["id"])
    today = today_vn().isoformat()

    def ids(query: str) -> list[int]:
        response = owner_client.get(f"{ISSUES}?{query}")
        assert response.status_code == 200, response.content
        return [item["id"] for item in response.json()["items"]]

    assert ids("") == [new["id"], old["id"]]
    assert ids(f"from={today}") == [new["id"]]
    assert ids(f"to={Issue.objects.get(pk=old['id']).issue_date}") == [old["id"]]
    assert ids(f"customer_id={customer.pk}") == [old["id"]]
    assert ids("kind=PRODUCT") == []
    assert ids("page=2&page_size=1") == [old["id"]]
    assert owner_client.get(f"{ISSUES}?page_size=1").json()["total"] == 2
    assert owner_client.get(f"{ISSUES}/999999").status_code == 404


def test_br19_create_and_cancel_are_audited(
    owner_client: Client,
    customer: Customer,
    grade2: Grade,
    lots: list[MaterialLot],
    daily_prices: list[Price],
) -> None:
    saved = created(owner_client, body(customer, line(grade2, lots[0])))
    post(owner_client, f"{ISSUES}/{saved['id']}/cancel", {"reason": "nhầm khách"})

    trail = list(
        AuditLog.objects.filter(entity__in=["issue", "issue_line", "material_lot"])
        .order_by("pk")
        .values_list("entity", "action")
    )
    assert trail == [
        ("issue", "CREATE"),
        ("issue_line", "CREATE"),
        ("material_lot", "UPDATE"),
        ("material_lot", "UPDATE"),
        ("issue", "CANCEL"),
    ]
    restock = AuditLog.objects.filter(entity="material_lot").order_by("pk").last()
    assert restock is not None
    assert restock.before is not None
    assert restock.after is not None
    assert (restock.before["status"], restock.after["status"]) == ("SOLD", "IN_STOCK")
    assert restock.before["issue_line_id"] == saved["lines"][0]["id"]
    assert restock.after["issue_line_id"] is None
    assert restock.reason == "nhầm khách"
