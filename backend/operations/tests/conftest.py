"""Fixture và hàm dựng dữ liệu dùng chung cho test operations (GĐ1).

Tài khoản OWNER, WORKSHOP và client đăng nhập sẵn (`owner`, `workshop`, `owner_client`,
`workshop_client`) lấy từ `backend/conftest.py`. Nguyên liệu VQ, QV và hạng Loại 1-3 do data
migration catalog seed sẵn; ở đây chỉ nạp ra.
"""

from __future__ import annotations

from decimal import Decimal
from typing import Any

import pytest

from accounts.models import User
from catalog.models import (
    Area,
    AreaLevel,
    Grade,
    Material,
    Plot,
    Price,
    Supplier,
    SupplierKind,
    SupplierStream,
)
from core.timeutil import today_vn
from operations.models import MaterialLot, Receipt

# (mã nguyên liệu, bậc) -> (giá mua, giá bán), VND/kg
PRICES: dict[tuple[str, int], tuple[int, int]] = {
    ("VQ", 1): (60_000, 75_000),
    ("VQ", 2): (50_000, 63_000),
    ("VQ", 3): (40_000, 50_000),
    ("QV", 1): (30_000, 38_000),
    ("QV", 2): (25_000, 32_000),
    ("QV", 3): (20_000, 26_000),
}


@pytest.fixture
def commune(db: None) -> Area:
    return Area.objects.get(code="CQ")  # Châu Quế, seed sẵn


@pytest.fixture
def village(commune: Area) -> Area:
    return Area.objects.create(code="CQ-T3", level=AreaLevel.VILLAGE, name="Thôn 3", parent=commune)


@pytest.fixture
def controlled_supplier(village: Area) -> Supplier:
    """Hộ dân đã duyệt, luồng kiểm soát, đúng 1 đồi mặc định."""
    supplier = Supplier.objects.create(
        code="NCC-CQ-001",
        name="Nguyễn Văn A",
        kind=SupplierKind.FARMER,
        area=village,
        stream=SupplierStream.CONTROLLED,
        public_consent=True,
    )
    Plot.objects.create(code="D-CQ-001-01", supplier=supplier, area=village, is_default=True)
    return supplier


@pytest.fixture
def plot(controlled_supplier: Supplier) -> Plot:
    return controlled_supplier.plots.get()


@pytest.fixture
def trader(commune: Area) -> Supplier:
    return Supplier.objects.create(
        code="NCC-CQ-002",
        name="Trần Thị B",
        kind=SupplierKind.TRADER,
        area=commune,
        stream=SupplierStream.GENERAL,
    )


@pytest.fixture
def vq(db: None) -> Material:
    return Material.objects.get(code="VQ")


@pytest.fixture
def qv(db: None) -> Material:
    return Material.objects.get(code="QV")


@pytest.fixture
def vq_grade(vq: Material) -> Grade:
    return vq.grades.get(rank=1)


@pytest.fixture
def qv_grade(qv: Material) -> Grade:
    return qv.grades.get(rank=1)


@pytest.fixture
def daily_prices(owner: User) -> list[Price]:
    """Giá mua, bán của hôm nay (giờ VN) cho đủ 2 nguyên liệu, mỗi loại 3 hạng."""
    return [
        Price.objects.create(
            grade=Grade.objects.get(material__code=code, rank=rank),
            price_date=today_vn(),
            buy_price=buy,
            sell_price=sell,
            updated_by=owner,
        )
        for (code, rank), (buy, sell) in PRICES.items()
    ]


def make_receipt(supplier: Supplier, actor: User, **overrides: Any) -> Receipt:
    """Tạo thẳng bằng ORM (bỏ qua service) để dựng dữ liệu cho test."""
    fields: dict[str, Any] = {
        "code": f"PN-TEST-{Receipt.objects.count() + 1:03d}",
        "receipt_date": today_vn(),
        "supplier": supplier,
        "total_kg": Decimal("10.00"),
        "total_amount": 600_000,
        "created_by": actor,
    }
    fields.update(overrides)
    return Receipt.objects.create(**fields)


def make_lot(receipt: Receipt, grade: Grade, **overrides: Any) -> MaterialLot:
    """Lô 10 kg của phiếu; `line_no` và mã tự tăng, luồng chụp từ người bán."""
    line_no = receipt.lots.count() + 1
    fields: dict[str, Any] = {
        "code": f"NL-TEST-{MaterialLot.objects.count() + 1:04d}",
        "receipt": receipt,
        "line_no": line_no,
        "material": grade.material,
        "grade": grade,
        "weight_kg": Decimal("10.00"),
        "unit_price": 60_000,
        "amount": 600_000,
        "stream": receipt.supplier.stream,
    }
    fields.update(overrides)
    return MaterialLot.objects.create(**fields)
