"""Lưới «12 người bán gần đây» trên phiếu nhập (TK 6.2): xếp theo phiếu nhập gần nhất."""

from __future__ import annotations

import datetime as dt
from typing import Any

from django.test import Client
from django.utils import timezone

from accounts.models import User
from catalog.models import Area, Plot, Supplier, SupplierKind, SupplierStream
from operations.models import DocumentStatus, Receipt

URL = "/api/v1/suppliers"


def make_supplier(area: Area, number: int, *, edited_days_ago: int = 0) -> Supplier:
    supplier = Supplier.objects.create(
        code=f"NCC-CQ-{number:03d}",
        name=f"Người bán {number}",
        kind=SupplierKind.TRADER,
        stream=SupplierStream.GENERAL,
        area=area,
    )
    # `updated_at` tự điền nên phải sửa thẳng
    Supplier.objects.filter(pk=supplier.pk).update(
        updated_at=timezone.now() - dt.timedelta(days=edited_days_ago)
    )
    return supplier


def make_receipt(
    supplier: Supplier,
    user: User,
    *,
    days_ago: int,
    status: str = DocumentStatus.SAVED,
) -> Receipt:
    moment = timezone.now() - dt.timedelta(days=days_ago)
    receipt = Receipt.objects.create(
        code=f"PN-{supplier.pk}-{days_ago}",
        receipt_date=timezone.localdate(moment),
        supplier=supplier,
        total_kg=1,
        total_amount=1,
        status=status,
        created_by=user,
    )
    Receipt.objects.filter(pk=receipt.pk).update(created_at=moment)
    return receipt


def recent(client: Client, limit: int = 12, **params: Any) -> list[dict[str, Any]]:
    response = client.get(URL, {"recent": limit, **params})
    assert response.status_code == 200, response.content
    items: list[dict[str, Any]] = response.json()["items"]
    return items


def ids(items: list[dict[str, Any]]) -> list[int]:
    return [item["id"] for item in items]


def test_receipt_beats_recently_edited_profile(
    workshop_client: Client, workshop: User, commune: Area
) -> None:
    a = make_supplier(commune, 1, edited_days_ago=100)
    b = make_supplier(commune, 2)
    make_receipt(a, workshop, days_ago=30)

    assert ids(recent(workshop_client)) == [a.pk, b.pk]
    assert ids(recent(workshop_client, limit=1)) == [a.pk]


def test_orders_by_latest_receipt_then_profile_update(
    workshop_client: Client, workshop: User, commune: Area
) -> None:
    a = make_supplier(commune, 1)
    b = make_supplier(commune, 2, edited_days_ago=50)
    older_edit = make_supplier(commune, 3, edited_days_ago=9)
    newer_edit = make_supplier(commune, 4, edited_days_ago=3)
    make_receipt(a, workshop, days_ago=20)
    make_receipt(a, workshop, days_ago=5)  # phiếu mới nhất của A mới tính
    make_receipt(b, workshop, days_ago=10)

    assert ids(recent(workshop_client)) == [a.pk, b.pk, newer_edit.pk, older_edit.pk]


def test_cancelled_receipt_does_not_count(
    workshop_client: Client, workshop: User, commune: Area
) -> None:
    only_cancelled = make_supplier(commune, 1, edited_days_ago=40)
    mixed = make_supplier(commune, 2)
    saved = make_supplier(commune, 3)
    unused = make_supplier(commune, 4, edited_days_ago=2)
    make_receipt(only_cancelled, workshop, days_ago=0, status=DocumentStatus.CANCELLED)
    make_receipt(mixed, workshop, days_ago=1, status=DocumentStatus.CANCELLED)
    make_receipt(mixed, workshop, days_ago=20)
    make_receipt(saved, workshop, days_ago=10)

    expected = [saved.pk, mixed.pk, unused.pk, only_cancelled.pk]
    assert ids(recent(workshop_client)) == expected


def test_limit_12_keeps_old_profile_with_receipt(
    workshop_client: Client, workshop: User, commune: Area
) -> None:
    regular = make_supplier(commune, 1, edited_days_ago=300)
    make_receipt(regular, workshop, days_ago=60)
    others = [make_supplier(commune, n, edited_days_ago=n) for n in range(2, 15)]

    items = recent(workshop_client)

    assert ids(items) == [regular.pk, *(s.pk for s in others[:11])]


def test_receipts_do_not_inflate_plots_count_and_filters_still_apply(
    workshop_client: Client, workshop: User, commune: Area, village: Area
) -> None:
    supplier = make_supplier(village, 1)
    make_supplier(commune, 2)
    for number in (1, 2):
        Plot.objects.create(
            code=f"D-CQ-001-{number:02d}",
            supplier=supplier,
            area=village,
            is_default=number == 1,
        )
    for days_ago in (1, 2, 3):
        make_receipt(supplier, workshop, days_ago=days_ago)

    items = recent(workshop_client, area_id=village.pk)

    assert ids(items) == [supplier.pk]
    assert items[0]["plots_count"] == 2


def test_no_match_returns_empty(workshop_client: Client, commune: Area) -> None:
    make_supplier(commune, 1)

    assert recent(workshop_client, q="khong co") == []
