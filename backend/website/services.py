"""Service PH3: DTO công khai (BR-17) và quản lý trang tĩnh (site_page).

DTO công khai là dict dựng tay theo whitelist, không dump nguyên model. Chỉ thêm trường khi đã
xác nhận được phép lộ ra ngoài: các test_br17_public_*_dto khoá đúng tập khoá. Service không
biết tới schema Ninja; api bọc dict thành schema `Public*Out`.
"""

from __future__ import annotations

import logging
import re
from dataclasses import asdict, dataclass
from typing import Any

from django.db import IntegrityError, transaction
from django.db.models import QuerySet

from accounts.models import User
from catalog.models import Product, ProductStatus, SlugRedirect
from core import audit
from core.errors import ApiError
from core.markdown import render_public_markdown
from core.schemas import require_http_url, require_media_path
from website.models import PageStatus, SitePage

logger = logging.getLogger("vyc.website")

BUY_CHANNELS = frozenset({"shopee", "tiktok", "zalo", "other"})
DEFAULT_LIMIT = 50
MAX_LIMIT = 100
MAX_OFFSET = 10_000  # trần của `offset`: chặn OFFSET khổng lồ từ URL công khai

# Đường dẫn gốc website đã dùng (route Astro, Caddy): trang tĩnh nằm ở `/<slug>` nên không được
# trùng. `lien-he` và ba trang chính sách không chặn: chúng là site_page, sửa trong màn quản lý.
RESERVED_PAGE_SLUGS = frozenset(
    {
        "san-pham",
        "quan-ly",
        "q",
        "truy-xuat",
        "api",
        "feed",
        "media",
        "healthz",
        "404",
        "500",
    }
)
# Cùng khuôn với `Slug` của schema ghi: chuỗi khác khuôn không thể là slug đã lưu qua API.
PUBLIC_SLUG_PATTERN = re.compile(r"[a-z0-9]+(?:-[a-z0-9]+)*")
PUBLIC_SLUG_MAX_LENGTH = 120
PAGE_UPDATABLE_FIELDS = frozenset(
    {"slug", "title", "body_md", "seo_title", "seo_description", "og_image_url", "status"}
)


def _drop(kind: str, product: Product) -> None:
    """Dữ liệu cũ hoặc sửa tay trong DB không được lọt ra ngoài, cũng không làm trang 500."""
    logger.warning("unsafe_url_dropped", extra={"kind": kind, "product_id": product.pk})


def _public_images(product: Product) -> list[dict[str, Any]]:
    """Giữ đúng khoá của ImageRef (backend.md 6.5); phần tử sai hình dạng hay URL lạ thì bỏ."""
    out: list[dict[str, Any]] = []
    raw = product.images if isinstance(product.images, list) else []
    for item in raw:
        try:
            out.append(
                {
                    "url": require_media_path(str(item["url"])),
                    "alt": str(item.get("alt", "")),
                    "key": str(item["key"]),
                    "w": int(item["w"]),
                    "h": int(item["h"]),
                    "widths": [int(w) for w in item["widths"]],
                }
            )
        except (KeyError, TypeError, ValueError, AttributeError):
            _drop("image", product)
    return out


def _public_buy_links(product: Product) -> list[dict[str, str]]:
    out: list[dict[str, str]] = []
    raw = product.buy_links if isinstance(product.buy_links, list) else []
    for item in raw:
        try:
            channel = str(item["channel"])
            if channel not in BUY_CHANNELS:
                raise ValueError(channel)
            out.append({"channel": channel, "url": require_http_url(str(item["url"]))})
        except (KeyError, TypeError, ValueError, AttributeError):
            _drop("buy_link", product)
    return out


def _og_image(images: list[dict[str, Any]]) -> str | None:
    """Bản JPEG 1200x630 của ảnh đầu: `/media/img/<key>-og.jpg` (backend.md 6.5)."""
    if not images:
        return None
    try:
        return require_media_path(f"/media/img/{images[0]['key']}-og.jpg")
    except ValueError:
        return None


def _availability(product: Product) -> str:
    """`serial_tracked = false` thì luôn còn hàng.

    Còn lại phải có serial IN_STOCK thuộc lô ACTIVE (backend.md 8). Bảng serial thuộc `operations`,
    chưa dựng ở khung này nên tạm coi là hết hàng; thay bằng một câu EXISTS khi có `operations`.
    """
    return "in_stock" if not product.serial_tracked else "out_of_stock"


def build_public_product(product: Product) -> dict[str, Any]:
    images = _public_images(product)
    return {
        "slug": product.slug,
        "sku": product.sku,
        "name": product.name,
        "spec": product.size_label,
        "unit": product.unit,
        "goods_type_name": product.goods_type.name.strip() or None,
        "retail_price": product.retail_price,
        "availability": _availability(product),
        "short_description": product.short_desc,
        "story_html": render_public_markdown(product.story_md),
        "usage_html": render_public_markdown(product.usage_md),
        "images": images,
        "og_image": _og_image(images),
        "buy_links": _public_buy_links(product),
        "seo_title": product.seo_title,
        "seo_description": product.seo_description,
        "updated_at": product.updated_at,
        "origin": None,  # khối «Nguồn gốc»: làm ở GĐ3
    }


def _published() -> QuerySet[Product]:
    return Product.objects.filter(status=ProductStatus.PUBLISHED).select_related("goods_type")


def list_public_products(
    *,
    goods_type: str | None = None,
    featured: bool = False,
    limit: int = DEFAULT_LIMIT,
    offset: int = 0,
) -> list[dict[str, Any]]:
    """Sản phẩm PUBLISHED. Mặc định mới cập nhật trước; `featured` thì chỉ sản phẩm có hạng,
    hạng tăng dần, cùng hạng thì mới cập nhật trước. Khoá cuối luôn là `id` để phân trang bằng
    `offset` không trùng hay sót."""
    qs = _published()
    if goods_type:
        qs = qs.filter(goods_type__code=goods_type)
    if featured:
        qs = qs.filter(featured_rank__isnull=False).order_by("featured_rank", "-updated_at", "id")
    else:
        qs = qs.order_by("-updated_at", "id")
    limit = min(max(limit, 1), MAX_LIMIT)
    offset = min(max(offset, 0), MAX_OFFSET)
    return [build_public_product(p) for p in qs[offset : offset + limit]]


def _is_public_slug(slug: str) -> bool:
    """Lọc slug lấy từ URL trước khi chạm DB: Postgres từ chối ký tự NUL bằng lỗi 500."""
    return len(slug) <= PUBLIC_SLUG_MAX_LENGTH and PUBLIC_SLUG_PATTERN.fullmatch(slug) is not None


def get_public_product(slug: str) -> dict[str, Any] | None:
    """Tra slug hiện hành, không thấy thì tra slug cũ. Không PUBLISHED hoặc không có: `None`.

    Gọi bằng slug cũ vẫn trả sản phẩm đích với slug mới; Astro so slug rồi tự 301.
    """
    if not _is_public_slug(slug):
        return None
    product = _published().filter(slug=slug).first()
    if product is None:
        redirect = (
            SlugRedirect.objects.filter(old_slug=slug).select_related("product__goods_type").first()
        )
        if redirect is not None and redirect.product.status == ProductStatus.PUBLISHED:
            product = redirect.product
    return build_public_product(product) if product is not None else None


def list_public_pages() -> list[dict[str, Any]]:
    """Trang tĩnh đã xuất bản, cho sitemap."""
    rows = SitePage.objects.filter(status=PageStatus.PUBLISHED).order_by("slug")
    return [{"slug": p.slug, "title": p.title, "updated_at": p.updated_at} for p in rows]


def _page_og_image(page: SitePage) -> str | None:
    """Ảnh chia sẻ của trang tĩnh. Không có, hoặc DB chứa đường dẫn lạ: `None`."""
    if not page.og_image_url:
        return None
    try:
        return require_media_path(page.og_image_url)
    except ValueError:
        logger.warning("unsafe_url_dropped", extra={"kind": "page_og_image", "page_id": page.pk})
        return None


def get_public_page(slug: str) -> dict[str, Any] | None:
    """Một trang đã xuất bản. Chưa đăng hoặc không có: `None`."""
    if not _is_public_slug(slug):
        return None
    page = SitePage.objects.filter(slug=slug, status=PageStatus.PUBLISHED).first()
    if page is None:
        return None
    return {
        "slug": page.slug,
        "title": page.title,
        "seo_title": page.seo_title,
        "seo_description": page.seo_description,
        "body_html": render_public_markdown(page.body_md) or "",
        "og_image_url": _page_og_image(page),
        "updated_at": page.updated_at,
    }


@dataclass(frozen=True)
class SitePageCreate:
    slug: str
    title: str
    body_md: str
    seo_title: str | None = None
    seo_description: str | None = None
    og_image_url: str | None = None


def _check_page_slug(slug: str, *, page_id: int | None = None) -> None:
    if slug in RESERVED_PAGE_SLUGS:
        raise ApiError(
            "SLUG_RESERVED",
            f"Đường dẫn «{slug}» website đang dùng cho trang khác, hãy chọn đường dẫn khác",
            field="slug",
        )
    others = SitePage.objects.filter(slug=slug)
    if page_id is not None:
        others = others.exclude(pk=page_id)
    if others.exists():
        raise ApiError("SLUG_TAKEN", f"Đường dẫn «{slug}» đã có trang khác dùng", field="slug")


@transaction.atomic
def create_site_page(*, data: SitePageCreate, actor: User) -> SitePage:
    """Tạo trang ở trạng thái DRAFT (đăng qua `update_site_page`)."""
    _check_page_slug(data.slug)
    page = SitePage(status=PageStatus.DRAFT, **asdict(data))
    try:
        # savepoint: IntegrityError do hai request tạo trùng cùng lúc không làm hỏng giao dịch ngoài
        with transaction.atomic():
            page.save()
    except IntegrityError:
        _check_page_slug(data.slug)
        raise
    audit.record(actor, page, "CREATE")
    return page


@transaction.atomic
def update_site_page(*, page_id: int, changes: dict[str, Any], actor: User) -> SitePage:
    """Sửa một phần: chỉ khoá trong `changes`. Không đổi gì thì không ghi audit_log.

    Đổi slug không để lại chuyển hướng (chưa có bảng cho trang): đường dẫn cũ trả 404.
    """
    unknown = set(changes) - PAGE_UPDATABLE_FIELDS
    if unknown:
        raise ValueError(f"trường không sửa được: {sorted(unknown)}")
    page = SitePage.objects.select_for_update().get(pk=page_id)
    changes = {k: v for k, v in changes.items() if getattr(page, k) != v}
    if not changes:
        return page

    before = audit.snapshot(page)
    new_slug = changes.get("slug")
    if new_slug is not None:
        _check_page_slug(new_slug, page_id=page.pk)
    for name, value in changes.items():
        setattr(page, name, value)
    try:
        with transaction.atomic():
            page.save()
    except IntegrityError:
        if new_slug is not None:
            _check_page_slug(new_slug, page_id=page.pk)
        raise
    audit.record(actor, page, "UPDATE", before=before)
    return page
