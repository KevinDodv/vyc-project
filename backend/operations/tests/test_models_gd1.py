"""Ràng buộc DB của receipt, material_lot, issue, issue_line (TK mục 4) và hook BR-21."""

from __future__ import annotations

import json
from decimal import Decimal
from typing import Any

import pytest
from django.db import IntegrityError, connection, transaction
from django.test import Client

from accounts.models import User
from catalog.models import (
    ActiveStatus,
    Customer,
    GoodsType,
    Grade,
    Material,
    Product,
    Supplier,
    SupplierStream,
)
from catalog.tests.conftest import make_product
from core.timeutil import today_vn
from operations.models import (
    DocumentStatus,
    Issue,
    IssueKind,
    IssueLine,
    LotStatus,
    MaterialLot,
    Receipt,
    SalesChannel,
)
from operations.tests.conftest import make_lot, make_receipt

pytestmark = pytest.mark.django_db


@pytest.fixture
def receipt(controlled_supplier: Supplier, workshop: User) -> Receipt:
    return make_receipt(controlled_supplier, workshop)


@pytest.fixture
def product(db: None) -> Product:
    return make_product(GoodsType.objects.get(code="TINH_DAU"))


def make_issue(actor: User, **overrides: Any) -> Issue:
    fields: dict[str, Any] = {
        "code": "PX-TEST-001",
        "issue_date": today_vn(),
        "kind": IssueKind.DRY_CINNAMON,
        "customer": Customer.objects.get(code="KH-0001"),
        "channel": SalesChannel.DIRECT,
        "total_amount": 0,
        "created_by": actor,
    }
    fields.update(overrides)
    return Issue.objects.create(**fields)


@pytest.fixture
def issue(workshop: User) -> Issue:
    return make_issue(workshop)


def assert_violates(constraint: str, action: Any) -> None:
    """`action()` bị đúng ràng buộc này chặn (không phải lỗi khác)."""
    with pytest.raises(IntegrityError) as caught, transaction.atomic():
        action()
    assert constraint in str(caught.value)


# ---------------------------------------------------------------- receipt, material_lot
def test_receipt_and_lot_defaults(receipt: Receipt, vq_grade: Grade) -> None:
    lot = make_lot(receipt, vq_grade)
    lot.refresh_from_db()
    assert receipt.status == DocumentStatus.SAVED
    assert lot.status == LotStatus.IN_STOCK
    assert lot.stream == SupplierStream.CONTROLLED
    assert lot.plot is None
    assert lot.issue_line is None


@pytest.mark.parametrize("weight", ["0", "-0.01"])
def test_lot_rejects_non_positive_weight(receipt: Receipt, vq_grade: Grade, weight: str) -> None:
    assert_violates(
        "material_lot_weight_kg_gt_0",
        lambda: make_lot(receipt, vq_grade, weight_kg=Decimal(weight)),
    )


def test_lot_unit_price_zero_ok_negative_rejected(receipt: Receipt, vq_grade: Grade) -> None:
    make_lot(receipt, vq_grade, unit_price=0, amount=0)
    assert_violates(
        "material_lot_unit_price_gte_0", lambda: make_lot(receipt, vq_grade, unit_price=-1)
    )


@pytest.mark.parametrize(
    ("field", "constraint"),
    [("status", "material_lot_status_valid"), ("stream", "material_lot_stream_valid")],
)
def test_lot_rejects_unknown_enum(
    receipt: Receipt, vq_grade: Grade, field: str, constraint: str
) -> None:
    assert_violates(constraint, lambda: make_lot(receipt, vq_grade, **{field: "LOST"}))


def test_lot_line_no_unique_per_receipt(
    receipt: Receipt, vq_grade: Grade, controlled_supplier: Supplier, workshop: User
) -> None:
    make_lot(receipt, vq_grade, line_no=1)
    assert_violates(
        "material_lot_receipt_line_uniq", lambda: make_lot(receipt, vq_grade, line_no=1)
    )
    make_lot(make_receipt(controlled_supplier, workshop), vq_grade, line_no=1)  # phiếu khác


def test_receipt_rejects_unknown_status(controlled_supplier: Supplier, workshop: User) -> None:
    assert_violates(
        "receipt_status_valid",
        lambda: make_receipt(controlled_supplier, workshop, status="DRAFT"),
    )


# ---------------------------------------------------------------- issue, issue_line
@pytest.mark.parametrize(
    ("field", "constraint"),
    [
        ("kind", "issue_kind_valid"),
        ("channel", "issue_channel_valid"),
        ("status", "issue_status_valid"),
    ],
)
def test_issue_rejects_unknown_enum(workshop: User, field: str, constraint: str) -> None:
    assert_violates(constraint, lambda: make_issue(workshop, **{field: "UNKNOWN"}))


def line_fields(kind: str, grade: Grade, product: Product) -> dict[str, Any]:
    if kind == "dry":
        return {"material": grade.material, "grade": grade, "weight_kg": Decimal("5.50")}
    return {"product": product, "quantity": 2}


def add_line(issue: Issue, **fields: Any) -> IssueLine:
    return IssueLine.objects.create(issue=issue, line_no=1, unit_price=0, amount=0, **fields)


@pytest.mark.parametrize("kind", ["dry", "product"])
def test_issue_line_accepts_both_kinds(
    issue: Issue, vq_grade: Grade, product: Product, kind: str
) -> None:
    line = add_line(issue, **line_fields(kind, vq_grade, product))
    assert line.is_gift is False


@pytest.mark.parametrize(
    ("kind", "changes"),
    [
        ("dry", {"material": None}),
        ("dry", {"grade": None}),
        ("dry", {"weight_kg": None}),
        ("dry", {"weight_kg": Decimal("0")}),
        ("product", {"product": None}),
        ("product", {"quantity": None}),
        ("product", {"quantity": 0}),
    ],
)
def test_issue_line_rejects_incomplete_line(
    issue: Issue, vq_grade: Grade, product: Product, kind: str, changes: dict[str, Any]
) -> None:
    fields = line_fields(kind, vq_grade, product) | changes
    assert_violates("issue_line_one_kind", lambda: add_line(issue, **fields))


def test_issue_line_rejects_mixed_kinds(issue: Issue, vq_grade: Grade, product: Product) -> None:
    fields = line_fields("dry", vq_grade, product) | line_fields("product", vq_grade, product)
    assert_violates("issue_line_one_kind", lambda: add_line(issue, **fields))


def test_lot_links_to_issue_line(
    issue: Issue, receipt: Receipt, vq_grade: Grade, product: Product
) -> None:
    line = add_line(issue, **line_fields("dry", vq_grade, product))
    lot = make_lot(receipt, vq_grade, status=LotStatus.SOLD, issue_line=line)
    assert list(line.lots.all()) == [lot]


def test_required_indexes_exist() -> None:
    """Index bắt buộc của TK mục 4 cho các bảng đợt này."""
    expected = {
        "material_lot": ["status", "material_id", "grade_id"],
        "receipt": ["receipt_date"],
        "issue": ["issue_date"],
    }
    with connection.cursor() as cursor:
        for table, columns in expected.items():
            found = connection.introspection.get_constraints(cursor, table).values()
            assert any(c["index"] and c["columns"] == columns for c in found), table


# ---------------------------------------------------------------- BR-21 (hook từ catalog)
def patch(client: Client, url: str, payload: dict[str, Any]) -> Any:
    return client.patch(url, data=json.dumps(payload), content_type="application/json")


def deactivate_supplier(client: Client, supplier: Supplier) -> Any:
    return patch(client, f"/api/v1/suppliers/{supplier.pk}", {"status": "INACTIVE"})


def deactivate_grade(client: Client, grade: Grade) -> Any:
    body = {"id": grade.pk, "rank": grade.rank, "name": grade.name, "status": "INACTIVE"}
    return patch(client, f"/api/v1/materials/{grade.material_id}", {"grades": [body]})


def deactivate_material(client: Client, material: Material) -> Any:
    return patch(client, f"/api/v1/materials/{material.pk}", {"status": "INACTIVE"})


@pytest.mark.parametrize("status", [LotStatus.IN_STOCK, LotStatus.RESERVED])
def test_br21_blocks_supplier_with_held_lot(
    owner_client: Client, receipt: Receipt, vq_grade: Grade, status: str
) -> None:
    make_lot(receipt, vq_grade, status=status)
    response = deactivate_supplier(owner_client, receipt.supplier)
    assert response.status_code == 409
    assert response.json()["code"] == "SUPPLIER_IN_USE"
    assert response.json()["details"]["rule"] == "BR-21"
    receipt.supplier.refresh_from_db()
    assert receipt.supplier.status == ActiveStatus.ACTIVE


@pytest.mark.parametrize("status", [LotStatus.IN_STOCK, LotStatus.RESERVED])
def test_br21_blocks_grade_and_material_with_held_lot(
    owner_client: Client, receipt: Receipt, vq_grade: Grade, status: str
) -> None:
    make_lot(receipt, vq_grade, status=status)

    response = deactivate_grade(owner_client, vq_grade)
    assert response.status_code == 409
    assert response.json()["code"] == "GRADE_HAS_LOTS"

    response = deactivate_material(owner_client, vq_grade.material)
    assert response.status_code == 409
    assert response.json()["code"] == "MATERIAL_HAS_LOTS"

    vq_grade.refresh_from_db()
    assert vq_grade.status == ActiveStatus.ACTIVE
    assert Material.objects.get(pk=vq_grade.material_id).status == ActiveStatus.ACTIVE


@pytest.mark.parametrize("status", [LotStatus.USED, LotStatus.SOLD, LotStatus.CANCELLED])
def test_br21_allows_when_no_lot_held(
    owner_client: Client, receipt: Receipt, vq_grade: Grade, status: str
) -> None:
    make_lot(receipt, vq_grade, status=status)
    assert deactivate_grade(owner_client, vq_grade).status_code == 200
    assert deactivate_supplier(owner_client, receipt.supplier).status_code == 200


def test_br21_lot_only_blocks_its_own_supplier_and_grade(
    owner_client: Client, receipt: Receipt, vq_grade: Grade, qv: Material, trader: Supplier
) -> None:
    make_lot(receipt, vq_grade)
    assert MaterialLot.objects.count() == 1
    assert deactivate_supplier(owner_client, trader).status_code == 200
    assert deactivate_grade(owner_client, vq_grade.material.grades.get(rank=2)).status_code == 200
    assert deactivate_material(owner_client, qv).status_code == 200
