"""BR-17 cho trang tĩnh: `GET /api/public/pages/{slug}` chỉ trả trang đã đăng, đúng tập khoá."""

from __future__ import annotations

import json
from typing import Any

import pytest
from django.test import Client

from website.models import PageStatus, SitePage

pytestmark = pytest.mark.django_db

ALLOWED_KEYS = {
    "slug",
    "title",
    "seo_title",
    "seo_description",
    "body_html",
    "og_image_url",
    "updated_at",
}


def make_page(**overrides: Any) -> SitePage:
    values: dict[str, Any] = {
        "slug": "cau-chuyen",
        "title": "Câu chuyện",
        "body_md": "## Quế Văn Yên\n\nTrồng trên **đồi cao**.",
        "status": PageStatus.PUBLISHED,
    }
    return SitePage.objects.create(**(values | overrides))


def get(client: Client, slug: str) -> Any:
    return client.get(f"/api/public/pages/{slug}")


def test_br17_published_page_has_only_allowed_keys(client: Client) -> None:
    make_page(seo_title="Tiêu đề SEO", seo_description="Mô tả", og_image_url="/media/a.jpg")
    r = get(client, "cau-chuyen")
    assert r.status_code == 200
    dto = json.loads(r.content)
    assert set(dto) == ALLOWED_KEYS
    assert (dto["slug"], dto["title"]) == ("cau-chuyen", "Câu chuyện")
    assert (dto["seo_title"], dto["seo_description"]) == ("Tiêu đề SEO", "Mô tả")
    assert dto["og_image_url"] == "/media/a.jpg"
    assert "<h2>Quế Văn Yên</h2>" in dto["body_html"]
    assert "<strong>đồi cao</strong>" in dto["body_html"]
    assert dto["updated_at"]


def test_br17_body_html_is_sanitized(client: Client) -> None:
    make_page(
        body_md='<script>alert(1)</script>\n\n<img src=x onerror="alert(2)">\n\n'
        "[bấm](javascript:alert(3))"
    )
    html = json.loads(get(client, "cau-chuyen").content)["body_html"]
    for bad in ("<script", "alert(1)", "<img", "onerror", "javascript:"):
        assert bad not in html, bad


@pytest.mark.parametrize(
    "stored", [None, "", "https://evil.example/a.jpg", "javascript:alert(1)", "/media/../x"]
)
def test_br17_missing_or_unsafe_og_image_is_null(client: Client, stored: str | None) -> None:
    """Ghi thẳng DB: giá trị sửa tay không lọt ra ngoài, cũng không làm trang 500."""
    make_page(og_image_url=stored)
    r = get(client, "cau-chuyen")
    assert r.status_code == 200
    dto = json.loads(r.content)
    assert set(dto) == ALLOWED_KEYS
    assert dto["og_image_url"] is None


def test_br17_blank_body_in_db_gives_empty_html(client: Client) -> None:
    make_page(body_md="  ")
    assert json.loads(get(client, "cau-chuyen").content)["body_html"] == ""


@pytest.mark.parametrize("slug", ["nhap", "khong-co"])
def test_br17_draft_or_unknown_page_is_404(client: Client, slug: str) -> None:
    make_page(slug="nhap", status=PageStatus.DRAFT)
    r = get(client, slug)
    assert (r.status_code, json.loads(r.content)["code"]) == (404, "NOT_FOUND")


def test_br17_public_page_is_get_only(client: Client) -> None:
    make_page()
    for method in (client.post, client.patch, client.put, client.delete):
        assert method("/api/public/pages/cau-chuyen").status_code == 405, method
