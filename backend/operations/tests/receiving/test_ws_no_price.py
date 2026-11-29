"""WORKSHOP không thấy giá, trừ phiếu chính mình đang lập (backend.md 4.3, mục 9 điểm 8)."""

from __future__ import annotations

from typing import Any

import pytest
from django.test import Client

from catalog.models import Grade, Supplier
from operations.tests.receiving.conftest import (
    LOTS,
    RECEIPTS,
    body,
    created,
    line,
    make_yesterday,
    post,
    price_keys,
)

pytestmark = pytest.mark.django_db

ALL_KEYS = {"unit_price", "amount", "total_amount"}
LINE_KEYS = {"unit_price", "amount"}


@pytest.fixture
def by_owner(
    owner_client: Client, controlled_supplier: Supplier, vq_grade: Grade, daily_prices: Any
) -> dict[str, Any]:
    return created(owner_client, body(controlled_supplier, line(vq_grade)))


@pytest.fixture
def by_workshop(
    workshop_client: Client, controlled_supplier: Supplier, vq_grade: Grade, daily_prices: Any
) -> dict[str, Any]:
    return created(workshop_client, body(controlled_supplier, line(vq_grade)))


def get(client: Client, url: str) -> Any:
    response = client.get(url)
    assert response.status_code == 200, response.content
    return response.json()


def test_ws_no_price_receipts_of_others(workshop_client: Client, by_owner: dict[str, Any]) -> None:
    one = get(workshop_client, f"{RECEIPTS}/{by_owner['id']}")
    printed = get(workshop_client, f"{RECEIPTS}/{by_owner['id']}/print")

    assert price_keys(one) == set()
    assert price_keys(printed) == set()
    assert one["lines"][0]["weight_kg"] == "10.00"
    assert printed["labels"]


def test_ws_no_price_receipt_list_even_own_draft(
    workshop_client: Client, by_workshop: dict[str, Any]
) -> None:
    page = get(workshop_client, RECEIPTS)

    assert page["total"] == 1
    assert page["items"][0]["lines"]
    assert price_keys(page) == set()


def test_ws_sees_price_of_own_draft(workshop_client: Client, by_workshop: dict[str, Any]) -> None:
    receipt = f"{RECEIPTS}/{by_workshop['id']}"

    assert price_keys(by_workshop) == ALL_KEYS
    assert price_keys(get(workshop_client, receipt)) == ALL_KEYS
    assert price_keys(get(workshop_client, f"{receipt}/print")) == ALL_KEYS


def test_ws_no_price_own_receipt_after_day(
    workshop_client: Client, by_workshop: dict[str, Any]
) -> None:
    make_yesterday(by_workshop["id"])
    receipt = f"{RECEIPTS}/{by_workshop['id']}"

    assert price_keys(get(workshop_client, receipt)) == set()
    assert price_keys(get(workshop_client, f"{receipt}/print")) == set()


def test_ws_no_price_after_cancel(workshop_client: Client, by_workshop: dict[str, Any]) -> None:
    response = post(workshop_client, f"{RECEIPTS}/{by_workshop['id']}/cancel")

    assert response.status_code == 200
    assert price_keys(response.json()) == set()
    assert price_keys(get(workshop_client, f"{RECEIPTS}/{by_workshop['id']}")) == set()


def test_ws_no_price_material_lots_even_own_draft(
    workshop_client: Client, by_workshop: dict[str, Any]
) -> None:
    rows = get(workshop_client, LOTS)
    one = get(workshop_client, f"{LOTS}/by-code/{by_workshop['lines'][0]['code']}")

    assert rows
    assert price_keys(rows) == set()
    assert price_keys(one) == set()


def test_owner_sees_price_everywhere(owner_client: Client, by_workshop: dict[str, Any]) -> None:
    receipt = f"{RECEIPTS}/{by_workshop['id']}"
    code = by_workshop["lines"][0]["code"]

    assert price_keys(get(owner_client, RECEIPTS)) == ALL_KEYS
    assert price_keys(get(owner_client, receipt)) == ALL_KEYS
    assert price_keys(get(owner_client, f"{receipt}/print")) == ALL_KEYS
    assert price_keys(get(owner_client, LOTS)) == LINE_KEYS
    assert price_keys(get(owner_client, f"{LOTS}/by-code/{code}")) == LINE_KEYS
    cancelled = post(owner_client, f"{receipt}/cancel").json()
    assert price_keys(cancelled) == ALL_KEYS


@pytest.mark.parametrize(
    "url", [RECEIPTS, f"{RECEIPTS}/1", f"{RECEIPTS}/1/print", LOTS, f"{LOTS}/by-code/NL-1"]
)
def test_anonymous_gets_401(client: Client, db: None, url: str) -> None:
    assert client.get(url).status_code == 401
