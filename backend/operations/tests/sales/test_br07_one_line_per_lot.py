"""BR-07: mỗi lô quế chỉ thuộc một dòng xuất, kể cả khi hai giao dịch cùng lấy một lúc."""

from __future__ import annotations

import threading
from contextlib import suppress
from datetime import date
from decimal import Decimal

import pytest
from django.db import connection
from django.test import Client

from accounts.models import User
from catalog.models import (
    Area,
    AreaLevel,
    Customer,
    CustomerKind,
    GoodsGroup,
    GoodsType,
    Grade,
    Material,
    Price,
    Supplier,
    SupplierKind,
    SupplierStream,
)
from core.errors import BusinessError
from core.roles import Role
from operations.models import Issue, IssueLine, LotStatus, MaterialLot
from operations.services import sales as service
from operations.tests.conftest import make_lot, make_receipt
from operations.tests.sales.conftest import ISSUES, body, created, line, post


@pytest.mark.django_db
def test_br07_sold_lot_cannot_be_issued_again(
    owner_client: Client,
    customer: Customer,
    grade2: Grade,
    lots: list[MaterialLot],
    daily_prices: list[Price],
) -> None:
    created(owner_client, body(customer, line(grade2, lots[0])))

    response = post(owner_client, ISSUES, body(customer, line(grade2, lots[1], lots[0])))

    assert response.status_code == 409
    error = response.json()
    assert error["code"] == "LOT_NOT_IN_STOCK"
    assert error["message"] == f"Lô {lots[0].code} không còn trong kho (đã bán)"
    assert error["details"]["rule"] == "BR-07"
    assert Issue.objects.count() == 1
    lots[1].refresh_from_db()
    assert lots[1].status == LotStatus.IN_STOCK


@pytest.mark.django_db
@pytest.mark.parametrize("status", [LotStatus.RESERVED, LotStatus.USED, LotStatus.CANCELLED])
def test_br07_lot_must_be_in_stock(
    owner_client: Client,
    customer: Customer,
    grade2: Grade,
    lots: list[MaterialLot],
    daily_prices: list[Price],
    status: str,
) -> None:
    MaterialLot.objects.filter(pk=lots[0].pk).update(status=status)

    response = post(owner_client, ISSUES, body(customer, line(grade2, lots[0])))

    assert response.status_code == 409
    assert response.json()["code"] == "LOT_NOT_IN_STOCK"
    assert lots[0].code in response.json()["message"]


@pytest.mark.django_db
@pytest.mark.parametrize("same_line", [True, False])
def test_br07_same_lot_twice_in_one_issue(
    owner_client: Client,
    customer: Customer,
    grade2: Grade,
    lots: list[MaterialLot],
    daily_prices: list[Price],
    same_line: bool,
) -> None:
    rows = (
        [line(grade2, lots[0], lots[0])]
        if same_line
        else [line(grade2, lots[0]), line(grade2, lots[0])]
    )

    response = post(owner_client, ISSUES, body(customer, *rows))

    assert response.status_code == 400
    assert response.json()["code"] == "LOT_DUPLICATE"
    assert not IssueLine.objects.exists()


@pytest.mark.django_db(transaction=True)
@pytest.mark.parametrize("reverse_second", [False, True], ids=["cung-thu-tu", "nguoc-thu-tu"])
def test_br07_two_transactions_take_the_same_lot(
    monkeypatch: pytest.MonkeyPatch, reverse_second: bool
) -> None:
    """Hai giao dịch cùng lấy hai lô: đúng một thành công, bên kia nhận LOT_NOT_IN_STOCK.

    Test giao dịch xoá DB sau mỗi lần chạy nên tự dựng dữ liệu, không dựa vào seed. Rào `inside`
    đặt ở bước cấp mã (sau khi đã kiểm lô): không có `FOR UPDATE` thì cả hai cùng tới đó và cùng
    ghi được; có khoá thì chỉ một bên tới, rào hết giờ rồi bên đó đi tiếp.
    """
    user = User.objects.create_user("xuong-br07", "pw-xuong-123", full_name="X", role=Role.WORKSHOP)
    goods = GoodsType.objects.create(code="T-BR07", name="Nhóm thử", grp=GoodsGroup.MATERIAL)
    material = Material.objects.create(code="T7", name="Quế thử", goods_type=goods)
    grade = Grade.objects.create(material=material, rank=1, name="Loại 1")
    province = Area.objects.create(code="T7", level=AreaLevel.PROVINCE, name="Tỉnh thử")
    area = Area.objects.create(code="T7X", level=AreaLevel.COMMUNE, name="Xã thử", parent=province)
    supplier = Supplier.objects.create(
        code="NCC-T7-001",
        name="Người bán thử",
        kind=SupplierKind.TRADER,
        area=area,
        stream=SupplierStream.GENERAL,
    )
    buyer = Customer.objects.create(code="KH-T7", name="Khách thử", kind=CustomerKind.AGENT)
    receipt = make_receipt(supplier, user, receipt_date=date(2026, 11, 20))
    lot_codes = [make_lot(receipt, grade).code for _ in range(2)]

    inside = threading.Barrier(2)
    issue_code = service.codes.issue_code

    def paused_issue_code(d: date) -> str:
        with suppress(threading.BrokenBarrierError):
            inside.wait(timeout=1)
        return issue_code(d)

    monkeypatch.setattr(service.codes, "issue_code", paused_issue_code)
    start = threading.Barrier(2)
    saved: list[str] = []
    errors: list[BaseException] = []

    def worker(codes_wanted: list[str]) -> None:
        try:
            start.wait(timeout=10)
            data = service.IssueCreate(
                kind="DRY_CINNAMON",
                customer_id=buyer.pk,
                lines=[
                    service.IssueLineInput(
                        material_id=material.pk,
                        grade_id=grade.pk,
                        weight_kg=Decimal("9.00"),
                        unit_price=1000,
                        lot_codes=codes_wanted,
                    )
                ],
            )
            saved.append(service.create_issue(data=data, actor=user).code)
        except BaseException as exc:
            errors.append(exc)
        finally:
            connection.close()

    second = lot_codes[::-1] if reverse_second else lot_codes
    threads = [threading.Thread(target=worker, args=(c,)) for c in (lot_codes, second)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join(timeout=30)

    assert not any(thread.is_alive() for thread in threads)
    assert len(saved) == 1, errors
    [error] = errors
    assert isinstance(error, BusinessError), error
    assert error.code == "LOT_NOT_IN_STOCK"
    assert Issue.objects.count() == 1
    line_id = IssueLine.objects.get().pk
    assert (
        list(MaterialLot.objects.values_list("status", "issue_line_id"))
        == [(LotStatus.SOLD, line_id)] * 2
    )
