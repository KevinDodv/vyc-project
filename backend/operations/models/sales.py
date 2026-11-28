"""Phiếu xuất và dòng phiếu xuất (bảng issue, issue_line; TK mục 4).

Đợt 2 (GĐ1) chưa có `issue.buyer_id`: GĐ2 thêm cột nullable cùng bảng buyer và index
issue(buyer_id). Lô nguồn của dòng quế khô nằm ở `material_lot.issue_line_id`.
"""

from __future__ import annotations

from django.conf import settings
from django.db import models
from django.db.models import Q

from catalog.models import Customer, Grade, Material, Product
from core.models import TimeStampedModel
from operations.models.common import DocumentStatus


class IssueKind(models.TextChoices):
    DRY_CINNAMON = "DRY_CINNAMON", "Quế khô"
    PRODUCT = "PRODUCT", "Thành phẩm"


class SalesChannel(models.TextChoices):
    DIRECT = "DIRECT", "Trực tiếp"
    WEBSITE = "WEBSITE", "Website"
    SHOPEE = "SHOPEE", "Shopee"
    TIKTOK = "TIKTOK", "TikTok Shop"
    LAZADA = "LAZADA", "Lazada"
    FACEBOOK_ZALO = "FACEBOOK_ZALO", "Facebook / Zalo"
    AGENT = "AGENT", "Đại lý"
    CORPORATE = "CORPORATE", "Quà tặng DN"
    EXPORTER = "EXPORTER", "DN xuất khẩu"
    OTHER = "OTHER", "Khác"


class Issue(TimeStampedModel):
    """Phiếu xuất."""

    code = models.TextField(unique=True)  # PX-261120-002
    issue_date = models.DateField()
    kind = models.TextField(choices=IssueKind.choices)
    customer = models.ForeignKey(Customer, on_delete=models.PROTECT, related_name="issues")
    channel = models.TextField(choices=SalesChannel.choices)
    order_ref = models.TextField(null=True, blank=True)  # noqa: DJ001  # mã đơn sàn / đơn web
    total_amount = models.BigIntegerField()  # VND
    status = models.TextField(choices=DocumentStatus.choices, default=DocumentStatus.SAVED)
    cancel_reason = models.TextField(null=True, blank=True)  # noqa: DJ001
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+"
    )

    class Meta:
        db_table = "issue"
        constraints = [
            models.CheckConstraint(condition=Q(kind__in=IssueKind.values), name="issue_kind_valid"),
            models.CheckConstraint(
                condition=Q(channel__in=SalesChannel.values), name="issue_channel_valid"
            ),
            models.CheckConstraint(
                condition=Q(status__in=DocumentStatus.values), name="issue_status_valid"
            ),
        ]
        indexes = [models.Index(fields=["issue_date"], name="issue_issue_date_idx")]

    def __str__(self) -> str:
        return self.code


class IssueLine(TimeStampedModel):
    """Một dòng: quế khô (nguyên liệu + hạng + kg) hoặc thành phẩm (sản phẩm + số lượng)."""

    issue = models.ForeignKey(Issue, on_delete=models.PROTECT, related_name="lines")
    line_no = models.SmallIntegerField()
    # DRY_CINNAMON
    material = models.ForeignKey(
        Material, on_delete=models.PROTECT, null=True, blank=True, related_name="issue_lines"
    )
    grade = models.ForeignKey(
        Grade, on_delete=models.PROTECT, null=True, blank=True, related_name="issue_lines"
    )
    # Số cân lúc bán
    weight_kg = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    # PRODUCT
    product = models.ForeignKey(
        Product, on_delete=models.PROTECT, null=True, blank=True, related_name="issue_lines"
    )
    quantity = models.IntegerField(null=True, blank=True)  # = số serial quét
    is_gift = models.BooleanField(default=False)  # quà tặng kèm đơn, đơn giá 0 (BR-25)
    unit_price = models.BigIntegerField()  # VND/kg hoặc VND/đơn vị
    amount = models.BigIntegerField()

    class Meta:
        db_table = "issue_line"
        constraints = [
            # `isnull=False` cho weight_kg, quantity: trong SQL `NULL > 0` là UNKNOWN, mà CHECK
            # coi UNKNOWN là đạt, nên thiếu hai điều kiện này thì dòng không có số vẫn lọt.
            models.CheckConstraint(
                condition=Q(
                    material__isnull=False,
                    grade__isnull=False,
                    weight_kg__isnull=False,
                    weight_kg__gt=0,
                    product__isnull=True,
                )
                | Q(
                    product__isnull=False,
                    quantity__isnull=False,
                    quantity__gt=0,
                    material__isnull=True,
                ),
                name="issue_line_one_kind",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.issue_id}/{self.line_no}"
