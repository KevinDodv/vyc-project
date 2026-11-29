"""BR-02 (chụp luồng lúc lưu), BR-03 (chưa duyệt, thương lái thì GENERAL) và chọn đồi."""

from __future__ import annotations

from typing import Any

import pytest
from django.test import Client

from catalog.models import ActiveStatus, Grade, Plot, Supplier, SupplierStream
from operations.models import MaterialLot, Receipt
from operations.tests.receiving.conftest import (
    RECEIPTS,
    add_plot,
    body,
    created,
    edit_line,
    line,
    patch,
    post,
)

pytestmark = pytest.mark.django_db


def test_br02_changing_supplier_stream_keeps_old_lot(
    owner_client: Client, controlled_supplier: Supplier, vq_grade: Grade, daily_prices: Any
) -> None:
    saved = created(owner_client, body(controlled_supplier, line(vq_grade)))
    controlled_supplier.stream = SupplierStream.GENERAL
    controlled_supplier.save()

    # Sửa phiếu: lô cũ giữ luồng, dòng thêm mới chụp luồng hiện tại.
    response = patch(
        owner_client,
        f"{RECEIPTS}/{saved['id']}",
        {"lines": [edit_line(saved["lines"][0], weight_kg="12"), line(vq_grade, "3")]},
    )

    assert response.status_code == 200, response.content
    assert [row["stream"] for row in response.json()["lines"]] == ["CONTROLLED", "GENERAL"]


@pytest.mark.parametrize("approved", [True, False])
def test_br03_unapproved_supplier_is_general(
    workshop_client: Client,
    controlled_supplier: Supplier,
    vq_grade: Grade,
    daily_prices: Any,
    approved: bool,
) -> None:
    controlled_supplier.approved = approved
    controlled_supplier.save()

    saved = created(workshop_client, body(controlled_supplier, line(vq_grade)))

    assert saved["lines"][0]["stream"] == ("CONTROLLED" if approved else "GENERAL")


def test_br03_trader_is_general(
    workshop_client: Client, trader: Supplier, vq_grade: Grade, daily_prices: Any
) -> None:
    saved = created(workshop_client, body(trader, line(vq_grade)))

    assert saved["lines"][0]["stream"] == "GENERAL"


def test_plot_single_may_be_sent_explicitly(
    workshop_client: Client,
    controlled_supplier: Supplier,
    plot: Plot,
    vq_grade: Grade,
    daily_prices: Any,
) -> None:
    saved = created(workshop_client, body(controlled_supplier, line(vq_grade), plot_id=plot.pk))

    assert (saved["plot_id"], saved["plot_code"]) == (plot.pk, plot.code)


def test_plot_ignores_inactive_plots(
    workshop_client: Client,
    controlled_supplier: Supplier,
    plot: Plot,
    vq_grade: Grade,
    daily_prices: Any,
) -> None:
    old = add_plot(controlled_supplier, status=ActiveStatus.INACTIVE)

    saved = created(workshop_client, body(controlled_supplier, line(vq_grade)))
    refused = post(
        workshop_client, RECEIPTS, body(controlled_supplier, line(vq_grade), plot_id=old.pk)
    )

    assert saved["plot_id"] == plot.pk
    assert (refused.status_code, refused.json()["code"]) == (400, "PLOT_INVALID")


def test_plot_required_when_two_plots(
    workshop_client: Client, controlled_supplier: Supplier, vq_grade: Grade, daily_prices: Any
) -> None:
    second = add_plot(controlled_supplier)

    missing = post(workshop_client, RECEIPTS, body(controlled_supplier, line(vq_grade)))
    saved = created(workshop_client, body(controlled_supplier, line(vq_grade), plot_id=second.pk))

    assert (missing.status_code, missing.json()["code"]) == (400, "PLOT_REQUIRED")
    assert saved["lines"][0]["plot_id"] == second.pk
    assert Receipt.objects.count() == 1


def test_plot_of_another_supplier_is_rejected(
    workshop_client: Client,
    trader: Supplier,
    plot: Plot,
    vq_grade: Grade,
    daily_prices: Any,
) -> None:
    response = post(workshop_client, RECEIPTS, body(trader, line(vq_grade), plot_id=plot.pk))

    assert (response.status_code, response.json()["code"]) == (400, "PLOT_INVALID")
    assert not MaterialLot.objects.exists()


def test_plot_change_moves_every_live_lot(
    owner_client: Client,
    controlled_supplier: Supplier,
    trader: Supplier,
    vq_grade: Grade,
    daily_prices: Any,
) -> None:
    saved = created(owner_client, body(controlled_supplier, line(vq_grade), line(vq_grade)))
    second = add_plot(controlled_supplier)
    foreign = add_plot(trader, "D-CQ-002-01")
    url = f"{RECEIPTS}/{saved['id']}"

    refused = patch(owner_client, url, {"plot_id": foreign.pk})
    moved = patch(owner_client, url, {"plot_id": second.pk})

    assert refused.json()["code"] == "PLOT_INVALID"
    assert moved.status_code == 200, moved.content
    assert {row["plot_id"] for row in moved.json()["lines"]} == {second.pk}
    assert moved.json()["plot_id"] == second.pk


def test_plot_added_later_is_attached_to_new_lines_only(
    owner_client: Client, controlled_supplier: Supplier, vq_grade: Grade, daily_prices: Any
) -> None:
    Plot.objects.filter(supplier=controlled_supplier).update(status=ActiveStatus.INACTIVE)
    saved = created(owner_client, body(controlled_supplier, line(vq_grade)))
    fresh = add_plot(controlled_supplier)

    response = patch(
        owner_client,
        f"{RECEIPTS}/{saved['id']}",
        {"lines": [edit_line(saved["lines"][0]), line(vq_grade)]},
    )

    assert response.status_code == 200, response.content
    assert [row["plot_id"] for row in response.json()["lines"]] == [None, fresh.pk]
