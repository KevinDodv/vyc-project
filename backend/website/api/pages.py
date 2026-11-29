"""Router `/api/v1/site-pages` (TK mục 9: GET cả hai vai, ghi chỉ OWNER).

Route ghi không khai `auth` nên rơi về `OWNER_ONLY` mặc định của `api_v1`. Không có xoá: ngừng
dùng bằng PATCH `{status: "INACTIVE"}`.
"""

from __future__ import annotations

from typing import cast

from django.db.models import Q
from django.http import HttpRequest
from ninja import Query, Router, Status

from accounts.models import User
from core.pagination import DEFAULT_PAGE_SIZE, Page, paginate
from core.permissions import ANY_STAFF
from website import services as service
from website.api.schemas.pages import SitePageIn, SitePageOut, SitePagePatch
from website.models import SitePage

router = Router(tags=["Trang tĩnh"])


def _actor(request: HttpRequest) -> User:
    return cast(User, request.user)  # RoleAuth đã chắc chắn là người dùng đăng nhập


@router.get("", auth=ANY_STAFF, response=Page[SitePageOut], summary="Danh sách trang tĩnh")
def list_site_pages(
    request: HttpRequest,
    page: int = Query(1, ge=1),
    page_size: int = Query(DEFAULT_PAGE_SIZE, ge=1, le=200),
    status: str | None = None,
    q: str | None = None,
) -> Page[SitePageOut]:
    qs = SitePage.objects.order_by("slug")
    if status:
        qs = qs.filter(status=status)
    if q:
        qs = qs.filter(Q(title__icontains=q) | Q(slug__icontains=q))
    rows, total = paginate(qs, page, page_size)
    items = [SitePageOut.model_validate(p) for p in rows]
    return Page[SitePageOut](items=items, total=total, page=page, page_size=page_size)


@router.get("/{page_id}", auth=ANY_STAFF, response=SitePageOut, summary="Chi tiết trang tĩnh")
def get_site_page(request: HttpRequest, page_id: int) -> SitePageOut:
    return SitePageOut.model_validate(SitePage.objects.get(pk=page_id))


@router.post("", response={201: SitePageOut}, summary="Tạo trang tĩnh (DRAFT)")
def create_site_page(request: HttpRequest, payload: SitePageIn) -> Status:
    data = service.SitePageCreate(**payload.model_dump())
    page = service.create_site_page(data=data, actor=_actor(request))
    return Status(201, SitePageOut.model_validate(page))


@router.patch("/{page_id}", response=SitePageOut, summary="Sửa trang tĩnh")
def update_site_page(request: HttpRequest, page_id: int, payload: SitePagePatch) -> SitePageOut:
    page = service.update_site_page(
        page_id=page_id, changes=payload.patch_fields(), actor=_actor(request)
    )
    return SitePageOut.model_validate(page)
