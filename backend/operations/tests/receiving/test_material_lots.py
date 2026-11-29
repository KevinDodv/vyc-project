"""GET /material-lots và /material-lots/by-code."""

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
)

pytestmark = pytest.mark.django_db


def test_lots_oldest_first_with_filters(
    owner_client: Client,
    controlled_supplier: Supplier,
    trader: Supplier,
    vq_grade: Grade,
    qv_grade: Grade,
    daily_prices: Any,
) -> None:
    newer = created(owner_client, body(controlled_supplier, line(vq_grade)))
    older = created(owner_client, body(trader, line(qv_grade)))
    make_yesterday(older["id"])
    cancelled = created(owner_client, body(trader, line(vq_grade)))
    post(owner_client, f"{RECEIPTS}/{cancelled['id']}/cancel")
    a, b, c = (r["lines"][0]["code"] for r in (newer, older, cancelled))

    def codes(query: str) -> list[str]:
        response = owner_client.get(f"{LOTS}{query}")
        assert response.status_code == 200, response.content
        return [row["code"] for row in response.json()]

    assert codes("") == [b, a, c]
    assert codes("?status=IN_STOCK") == [b, a]
    assert codes("?status=CANCELLED") == [c]
    assert codes(f"?material_id={qv_grade.material_id}") == [b]
    assert codes(f"?grade_id={vq_grade.pk}&status=IN_STOCK") == [a]
    assert codes("?stream=GENERAL&status=IN_STOCK") == [b]
    assert codes("?stream=CONTROLLED") == [a]


@pytest.mark.parametrize("query", ["?status=XYZ", "?stream=XYZ", "?grade_id=abc"])
def test_lots_bad_filter_is_400(owner_client: Client, query: str) -> None:
    assert owner_client.get(f"{LOTS}{query}").status_code == 400


def test_lot_by_code(
    workshop_client: Client, controlled_supplier: Supplier, vq_grade: Grade, daily_prices: Any
) -> None:
    saved = created(workshop_client, body(controlled_supplier, line(vq_grade, "7.5")))
    code = saved["lines"][0]["code"]

    found = workshop_client.get(f"{LOTS}/by-code/{code.lower()}")
    missing = workshop_client.get(f"{LOTS}/by-code/NL-0000-0000")

    assert found.status_code == 200, found.content
    data = found.json()
    assert (data["code"], data["weight_kg"], data["receipt_code"]) == (code, "7.50", saved["code"])
    assert data["supplier_name"] == controlled_supplier.name
    assert (missing.status_code, missing.json()["code"]) == (404, "NOT_FOUND")
