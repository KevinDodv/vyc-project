"""Phiếu nhập quế khô và lô nguyên liệu (bảng receipt, material_lot; TK mục 4).

Đợt 2 (GĐ1) chưa có `material_lot.production_order_id`: GĐ2 thêm cột nullable cùng bảng
production_order và index material_lot(production_order_id).
"""

from __future__ import annotations

from django.conf import settings
from django.db import models
from django.db.models import Q

from catalog.models import Grade, Material, Plot, Supplier, SupplierStream
from core.models import TimeStampedModel
from operations.models.common import DocumentStatus


class LotStatus(models.TextChoices):
    IN_STOCK = "IN_STOCK", "Trong kho"
    RESERVED = "RESERVED", "Đã vào lệnh"
    USED = "USED", "Đã dùng"
    SOLD = "SOLD", "Đã bán"
    CANCELLED = "CANCELLED", "Đã huỷ"


class Receipt(TimeStampedModel):
    """Phiếu nhập (phiếu cân)."""

    code = models.TextField(unique=True)  # PN-261120-001
    receipt_date = models.DateField()
    supplier = models.ForeignKey(Supplier, on_delete=models.PROTECT, related_name="receipts")
    total_kg = models.DecimalField(max_digits=10, decimal_places=2)
    total_amount = models.BigIntegerField()  # VND
    note = models.TextField(null=True, blank=True)  # noqa: DJ001
    photo_url = models.TextField(null=True, blank=True)  # noqa: DJ001
    status = models.TextField(choices=DocumentStatus.choices, default=DocumentStatus.SAVED)
    cancel_reason = models.TextField(null=True, blank=True)  # noqa: DJ001
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+"
    )

    class Meta:
        db_table = "receipt"
        constraints = [
            models.CheckConstraint(
                condition=Q(status__in=DocumentStatus.values), name="receipt_status_valid"
            ),
        ]
        indexes = [models.Index(fields=["receipt_date"], name="receipt_receipt_date_idx")]

    def __str__(self) -> str:
        return self.code


class MaterialLot(TimeStampedModel):
    """Lô nguyên liệu: 1 dòng phiếu nhập = 1 lô."""

    code = models.TextField(unique=True)  # NL-2611-0045
    receipt = models.ForeignKey(Receipt, on_delete=models.PROTECT, related_name="lots")
    line_no = models.SmallIntegerField()
    material = models.ForeignKey(Material, on_delete=models.PROTECT, related_name="material_lots")
    # Hạng lần 1
    grade = models.ForeignKey(Grade, on_delete=models.PROTECT, related_name="material_lots")
    weight_kg = models.DecimalField(max_digits=10, decimal_places=2)
    unit_price = models.BigIntegerField()  # VND/kg
    amount = models.BigIntegerField()  # = round(weight_kg * unit_price), service tính
    plot = models.ForeignKey(
        Plot, on_delete=models.PROTECT, null=True, blank=True, related_name="material_lots"
    )
    stream = models.TextField(choices=SupplierStream.choices)  # chụp từ supplier.stream lúc lưu
    status = models.TextField(choices=LotStatus.choices, default=LotStatus.IN_STOCK)
    # Có giá trị khi SOLD
    issue_line = models.ForeignKey(
        "operations.IssueLine",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="lots",
    )

    class Meta:
        db_table = "material_lot"
        constraints = [
            models.CheckConstraint(
                condition=Q(weight_kg__gt=0), name="material_lot_weight_kg_gt_0"
            ),
            models.CheckConstraint(
                condition=Q(unit_price__gte=0), name="material_lot_unit_price_gte_0"
            ),
            models.CheckConstraint(
                condition=Q(stream__in=SupplierStream.values), name="material_lot_stream_valid"
            ),
            models.CheckConstraint(
                condition=Q(status__in=LotStatus.values), name="material_lot_status_valid"
            ),
            models.UniqueConstraint(
                fields=["receipt", "line_no"], name="material_lot_receipt_line_uniq"
            ),
        ]
        indexes = [
            models.Index(fields=["status", "material", "grade"], name="material_lot_stock_idx"),
        ]

    def __str__(self) -> str:
        return self.code
