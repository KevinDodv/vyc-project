"""Dữ liệu mẫu để thử nhập, xuất quế khô (AC-01..07). Chạy trong container backend:

    manage.py shell < /local/du_lieu_mau.py

Cần tài khoản `chu` (tao_tai_khoan.py). Tạo qua service nên mã, audit_log giống dữ liệu nhập tay.
Chạy lại được: thôn, người bán, khách đã có theo tên thì bỏ qua; giá chỉ điền cho hạng chưa từng
có giá, không đè giá người dùng đã sửa. Mọi tên là bịa. Không bao giờ cho prod.
"""

from django.conf import settings
from django.db import transaction
from django.utils import timezone

from accounts.models import User
from catalog.models import Area, Customer, Grade, Price, Supplier
from catalog.services.areas import AreaCreate, create_area
from catalog.services.customers import CustomerCreate, create_customer
from catalog.services.prices import PriceInput, save_sheet
from catalog.services.suppliers import (
    PlotCreate,
    SupplierCreate,
    SupplierUpdate,
    create_plot,
    create_supplier,
    update_supplier,
)

# (mua, bán) đ/kg theo mã nguyên liệu và hạng. Loại 1 Vỏ quế 45.000 khớp AC-01.
PRICES = {
    ("VQ", 1): (45000, 52000),
    ("VQ", 2): (38000, 44000),
    ("VQ", 3): (30000, 35000),
    ("QV", 1): (22000, 27000),
    ("QV", 2): (18000, 22000),
    ("QV", 3): (12000, 15000),
}
# (tên, kiểu, số đồi, luồng kiểm soát)
SUPPLIERS = [
    ("Nguyễn Văn Hùng (mẫu)", "FARMER", 1, True),
    ("Đặng Thị Mai (mẫu)", "FARMER", 2, True),
    ("Thương lái Bình (mẫu)", "TRADER", 0, False),
]
VILLAGE = "Thôn Mẫu"


@transaction.atomic
def seed() -> None:
    owner = User.objects.get(username="chu")
    commune = Area.objects.get(code="CQ")
    village = Area.objects.filter(parent=commune, name=VILLAGE).first() or create_area(
        data=AreaCreate(code="CQ-MAU", level="VILLAGE", name=VILLAGE, parent_id=commune.pk),
        actor=owner,
    )
    for name, kind, plots, controlled in SUPPLIERS:
        if Supplier.objects.filter(name=name).exists():
            continue
        supplier = create_supplier(
            data=SupplierCreate(name=name, kind=kind, area_id=village.pk), actor=owner
        ).supplier
        for _ in range(plots):
            create_plot(supplier_id=supplier.pk, data=PlotCreate(area_id=village.pk), actor=owner)
        if controlled:
            update_supplier(
                supplier_id=supplier.pk, data=SupplierUpdate(stream="CONTROLLED"), actor=owner
            )
        print(f"du_lieu_mau: đã tạo người bán {name}")

    if not Customer.objects.filter(name="Công ty xuất khẩu (mẫu)").exists():
        create_customer(
            data=CustomerCreate(name="Công ty xuất khẩu (mẫu)", kind="EXPORTER"), actor=owner
        )
        print("du_lieu_mau: đã tạo khách xuất khẩu")

    priced = set(Price.objects.values_list("grade_id", flat=True))
    items = []
    for grade in Grade.objects.select_related("material"):
        values = PRICES.get((grade.material.code, grade.rank))
        if values and grade.pk not in priced:
            items.append(PriceInput(grade_id=grade.pk, buy_price=values[0], sell_price=values[1]))
    if items:
        save_sheet(date=timezone.localdate(), items=items, actor=owner)
        print(f"du_lieu_mau: đã điền giá hôm nay cho {len(items)} hạng")


if settings.ENVIRONMENT != "dev":
    raise SystemExit("du_lieu_mau: chỉ chạy ở ENVIRONMENT=dev")
seed()
print("du_lieu_mau: xong")
