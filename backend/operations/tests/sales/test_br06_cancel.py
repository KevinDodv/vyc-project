"""BR-06: phiếu xuất không sửa, chỉ huỷ theo quyền như BR-05; huỷ thì lô về kho (kèm BR-21)."""

from __future__ import annotations

from typing import Any

import pytest
from django.db.models import QuerySet
from django.test import Client

from accounts.models import User
from catalog.models import ActiveStatus, Customer, Grade, Material, Price, Supplier
from core.roles import Role
from operations.models import DocumentStatus, Issue, LotStatus, MaterialLot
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


@pytest.fixture
def saved(
    workshop_client: Client,
    customer: Customer,
    grade2: Grade,
    lots: list[MaterialLot],
    daily_prices: list[Price],
) -> dict[str, Any]:
    """Phiếu một dòng, hai lô, do xưởng lập hôm nay."""
    return created(workshop_client, body(customer, line(grade2, lots[0], lots[1])))


def cancel(client: Client, issue: dict[str, Any], reason: str | None = None) -> Any:
    return post(client, f"{ISSUES}/{issue['id']}/cancel", {"reason": reason})


def statuses(issue: dict[str, Any]) -> list[tuple[str, int | None]]:
    ids = [lot["id"] for row in issue["lines"] for lot in row["lots"]]
    return list(
        MaterialLot.objects.filter(pk__in=ids).order_by("pk").values_list("status", "issue_line_id")
    )


def test_br06_cancel_returns_lots_to_stock_and_they_can_be_sold_again(
    workshop_client: Client,
    saved: dict[str, Any],
    customer: Customer,
    grade2: Grade,
    lots: list[MaterialLot],
) -> None:
    response = cancel(workshop_client, saved)

    assert response.status_code == 200, response.content
    data = response.json()
    assert data["status"] == "CANCELLED"
    assert data["lines"][0]["lots"] == []
    assert data["total_kg"] == "10.00"  # phiếu huỷ giữ số đã ghi
    assert secret_keys(data) == set()  # hết là phiếu đang lập
    assert statuses(saved) == [(LotStatus.IN_STOCK, None)] * 2
    created(workshop_client, body(customer, line(grade2, lots[0])))


def test_br06_cannot_edit_issue(owner_client: Client, saved: dict[str, Any]) -> None:
    url = f"{ISSUES}/{saved['id']}"
    for method in (owner_client.patch, owner_client.put, owner_client.delete):
        assert method(url).status_code == 405


def test_br06_cannot_cancel_twice_or_print_cancelled(
    owner_client: Client, saved: dict[str, Any]
) -> None:
    assert cancel(owner_client, saved).status_code == 200

    again = cancel(owner_client, saved)
    printed = owner_client.get(f"{ISSUES}/{saved['id']}/print")

    for response in (again, printed):
        assert response.status_code == 409
        assert response.json()["code"] == "ISSUE_CANCELLED"


def test_br06_workshop_cannot_cancel_others_issue(saved: dict[str, Any]) -> None:
    other = User.objects.create_user(
        "xuong2", "pw-xuong-123", full_name="Xưởng 2", role=Role.WORKSHOP
    )
    client = Client()
    client.force_login(other)

    response = cancel(client, saved)

    assert response.status_code == 403
    assert response.json()["message"] == "Bạn chỉ huỷ được phiếu do mình lập"
    assert statuses(saved)[0][0] == LotStatus.SOLD


def test_br06_past_day_only_owner_with_reason(
    owner_client: Client, workshop_client: Client, saved: dict[str, Any]
) -> None:
    make_yesterday(saved["id"])

    denied = cancel(workshop_client, saved, "nhầm")
    no_reason = cancel(owner_client, saved, "  ")

    assert denied.status_code == 403
    assert denied.json()["message"] == "Chỉ chủ doanh nghiệp được huỷ phiếu ngày trước"
    assert no_reason.status_code == 400
    assert no_reason.json()["code"] == "REASON_REQUIRED"
    assert Issue.objects.get().status == DocumentStatus.SAVED

    done = cancel(owner_client, saved, " khách trả hàng ")
    assert done.status_code == 200
    assert done.json()["cancel_reason"] == "khách trả hàng"


@pytest.mark.parametrize("target", ["supplier", "grade", "material"])
def test_br21_cancel_blocked_while_lot_owner_is_inactive(
    owner_client: Client,
    saved: dict[str, Any],
    trader: Supplier,
    grade2: Grade,
    vq: Material,
    target: str,
) -> None:
    targets: dict[str, tuple[QuerySet[Any], str]] = {
        "supplier": (Supplier.objects.filter(pk=trader.pk), trader.name),
        "grade": (Grade.objects.filter(pk=grade2.pk), grade2.name),
        "material": (Material.objects.filter(pk=vq.pk), vq.name),
    }
    rows, name = targets[target]
    rows.update(status=ActiveStatus.INACTIVE)

    response = cancel(owner_client, saved)

    assert response.status_code == 409
    error = response.json()
    assert (error["code"], error["details"]["rule"]) == ("RESTOCK_BLOCKED", "BR-21")
    assert name in error["message"]
    assert Issue.objects.get().status == DocumentStatus.SAVED
    assert [status for status, _ in statuses(saved)] == [LotStatus.SOLD] * 2

    rows.update(status=ActiveStatus.ACTIVE)
    assert cancel(owner_client, saved).status_code == 200


def test_br21_sold_lots_free_the_supplier_then_block_cancel(
    owner_client: Client,
    workshop_client: Client,
    customer: Customer,
    trader: Supplier,
    grade2: Grade,
    lots: list[MaterialLot],
    daily_prices: list[Price],
) -> None:
    """Ca thật: bán hết lô, chủ ngừng người bán qua API, rồi mới huỷ phiếu."""
    issue = created(
        workshop_client,
        body(
            customer,
            line(grade2, lots[0], lots[1], lots[2]),
        ),
    )
    stopped = owner_client.patch(
        f"/api/v1/suppliers/{trader.pk}", {"status": "INACTIVE"}, content_type="application/json"
    )
    assert stopped.status_code == 200, stopped.content

    response = cancel(workshop_client, issue)

    assert response.status_code == 409
    assert trader.name in response.json()["message"]
