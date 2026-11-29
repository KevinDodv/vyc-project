"""Schema vào/ra của `/api/v1/site-pages` (TK mục 9). Trang tĩnh không có trường giá nên hai vai
dùng chung một schema ra."""

from __future__ import annotations

from datetime import datetime
from typing import Annotated, Any, ClassVar, Literal

from ninja import Schema
from pydantic import AfterValidator, StringConstraints, model_validator

from catalog.api.schemas.products import Slug
from core.schemas import SafeMediaPath


def _reject_nul(value: str) -> str:
    if "\x00" in value:
        raise ValueError("Không được chứa ký tự NUL")  # Postgres từ chối NUL bằng lỗi 500
    return value


_NO_NUL = AfterValidator(_reject_nul)
Title = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200), _NO_NUL
]
# Giữ nguyên khoảng trắng đầu dòng (Markdown), chỉ đòi có ít nhất một ký tự không trắng.
Body = Annotated[str, StringConstraints(pattern=r"\S", max_length=50000), _NO_NUL]
SeoTitle = Annotated[str, StringConstraints(max_length=70), _NO_NUL]
SeoDescription = Annotated[str, StringConstraints(max_length=170), _NO_NUL]
# INACTIVE là cách «ngừng dùng» chung của danh mục (TK mục 9); site_page lưu thành DRAFT.
PageStatusIn = Literal["DRAFT", "PUBLISHED", "INACTIVE"]


class SitePageIn(Schema):
    slug: Slug
    title: Title
    body_md: Body
    seo_title: SeoTitle | None = None
    seo_description: SeoDescription | None = None
    og_image_url: SafeMediaPath | None = None


class SitePagePatch(Schema):
    """Chỉ đổi trường có trong body. Trường SEO, ảnh gửi `null` là xoá giá trị."""

    slug: Slug | None = None
    title: Title | None = None
    body_md: Body | None = None
    seo_title: SeoTitle | None = None
    seo_description: SeoDescription | None = None
    og_image_url: SafeMediaPath | None = None
    status: PageStatusIn | None = None
    # Cột NOT NULL: gửi `null` là sai.
    _NOT_NULL: ClassVar[frozenset[str]] = frozenset({"slug", "title", "body_md", "status"})

    @model_validator(mode="after")
    def _reject_null_for_required(self) -> SitePagePatch:
        for name in self._NOT_NULL & self.model_fields_set:
            if getattr(self, name) is None:
                raise ValueError(f"{name} không được để trống")
        return self

    def patch_fields(self) -> dict[str, Any]:
        """Các trường client thật sự gửi; `INACTIVE` đổi thành `DRAFT`."""
        fields = self.model_dump(exclude_unset=True)
        if fields.get("status") == "INACTIVE":
            fields["status"] = "DRAFT"
        return fields


class SitePageOut(Schema):
    id: int
    slug: str
    title: str
    body_md: str
    seo_title: str | None
    seo_description: str | None
    og_image_url: str | None
    status: Literal["DRAFT", "PUBLISHED"]
    created_at: datetime
    updated_at: datetime
