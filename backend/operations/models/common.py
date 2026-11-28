"""Enum dùng chung cho các chứng từ kho (cột `status` SAVED / CANCELLED)."""

from __future__ import annotations

from django.db import models


class DocumentStatus(models.TextChoices):
    SAVED = "SAVED", "Đã lưu"
    CANCELLED = "CANCELLED", "Đã huỷ"
