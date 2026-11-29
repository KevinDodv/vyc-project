"""`/api/v1/site-pages` (TK mục 9): phân quyền, slug duy nhất và slug dành riêng, audit_log."""

from __future__ import annotations

import json
from typing import Any

import pytest
from django.test import Client

from accounts.models import User
from core.models import AuditLog
from website.models import PageStatus, SitePage
from website.services import RESERVED_PAGE_SLUGS

pytestmark = pytest.mark.django_db

URL = "/api/v1/site-pages"
BODY = {"slug": "cau-chuyen", "title": "Câu chuyện", "body_md": "Nội dung"}
SITE_PAGE_SLUGS = (
    "lien-he",
    "chinh-sach-bao-mat",
    "chinh-sach-doi-tra",
    "chinh-sach-van-chuyen",
)


def send(client: Client, method: str, url: str, body: dict[str, Any]) -> tuple[int, Any]:
    r = getattr(client, method)(url, json.dumps(body), content_type="application/json")
    return r.status_code, json.loads(r.content)


def make_page(slug: str = "cau-chuyen", **overrides: Any) -> SitePage:
    values: dict[str, Any] = {"title": "Câu chuyện", "body_md": "Nội dung"}
    return SitePage.objects.create(slug=slug, **(values | overrides))


def audits() -> list[AuditLog]:
    return list(AuditLog.objects.filter(entity="site_page").order_by("id"))


def test_owner_creates_draft_with_audit(owner_client: Client, owner: User) -> None:
    status, page = send(owner_client, "post", URL, BODY | {"status": "PUBLISHED"})
    assert status == 201
    assert (page["slug"], page["status"]) == ("cau-chuyen", "DRAFT")
    assert owner_client.get(f"/api/public/pages/{page['slug']}").status_code == 404
    [log] = audits()
    assert (log.action, log.entity_id, log.user_id) == ("CREATE", page["id"], owner.pk)
    assert log.after is not None and log.after["slug"] == "cau-chuyen"


def test_publish_then_deactivate(owner_client: Client) -> None:
    page = make_page()
    url = f"{URL}/{page.pk}"
    status, out = send(owner_client, "patch", url, {"status": "PUBLISHED"})
    assert (status, out["status"]) == (200, "PUBLISHED")
    assert owner_client.get("/api/public/pages/cau-chuyen").status_code == 200

    status, out = send(owner_client, "patch", url, {"status": "INACTIVE"})
    assert (status, out["status"]) == (200, "DRAFT")
    assert owner_client.get("/api/public/pages/cau-chuyen").status_code == 404
    assert [log.action for log in audits()] == ["UPDATE", "UPDATE"]
    last = audits()[-1]
    assert last.before is not None and last.after is not None
    assert (last.before["status"], last.after["status"]) == ("PUBLISHED", "DRAFT")


def test_patch_changes_only_sent_fields_and_null_clears(owner_client: Client) -> None:
    page = make_page(seo_title="SEO", seo_description="Mô tả")
    status, out = send(owner_client, "patch", f"{URL}/{page.pk}", {"seo_title": None})
    assert status == 200
    assert (out["seo_title"], out["seo_description"], out["title"]) == (None, "Mô tả", page.title)


def test_noop_patch_writes_no_audit(owner_client: Client) -> None:
    page = make_page()
    body = {"title": page.title, "slug": page.slug, "status": "INACTIVE"}
    assert send(owner_client, "patch", f"{URL}/{page.pk}", body)[0] == 200
    assert audits() == []


def test_duplicate_slug_is_400_on_create_and_patch(owner_client: Client) -> None:
    make_page()
    other = make_page("vung-que")
    for method, url, body in (
        ("post", URL, BODY),
        ("patch", f"{URL}/{other.pk}", {"slug": "cau-chuyen"}),
    ):
        status, error = send(owner_client, method, url, body)
        assert (status, error["code"]) == (400, "SLUG_TAKEN"), method
        assert error["details"]["field"] == "slug"
    other.refresh_from_db()
    assert other.slug == "vung-que"
    assert SitePage.objects.count() == 2
    assert audits() == []


def test_reserved_set_covers_site_routes() -> None:
    assert {"san-pham", "quan-ly", "q", "truy-xuat", "api", "feed"} <= RESERVED_PAGE_SLUGS
    assert not set(SITE_PAGE_SLUGS) & RESERVED_PAGE_SLUGS


@pytest.mark.parametrize("slug", SITE_PAGE_SLUGS)
def test_contact_and_policy_slugs_are_site_pages(owner_client: Client, slug: str) -> None:
    status, page = send(owner_client, "post", URL, BODY | {"slug": slug})
    assert (status, page["slug"]) == (201, slug)
    assert send(owner_client, "patch", f"{URL}/{page['id']}", {"status": "PUBLISHED"})[0] == 200
    assert owner_client.get(f"/api/public/pages/{slug}").status_code == 200


@pytest.mark.parametrize("slug", sorted(RESERVED_PAGE_SLUGS))
def test_reserved_slug_is_400_on_create_and_patch(owner_client: Client, slug: str) -> None:
    page = make_page()
    for method, url, body in (
        ("post", URL, BODY | {"slug": slug}),
        ("patch", f"{URL}/{page.pk}", {"slug": slug}),
    ):
        status, error = send(owner_client, method, url, body)
        assert (status, error["code"]) == (400, "SLUG_RESERVED"), method
    assert list(SitePage.objects.values_list("slug", flat=True)) == ["cau-chuyen"]


@pytest.mark.parametrize(
    "bad",
    [
        {"slug": "Câu chuyện"},
        {"slug": "a/b"},
        {"title": "   "},
        {"body_md": " \n "},
        {"seo_title": "x" * 71},
        {"seo_description": "x" * 171},
        {"og_image_url": "javascript:alert(1)"},
    ],
)
def test_invalid_input_is_400(owner_client: Client, bad: dict[str, Any]) -> None:
    status, error = send(owner_client, "post", URL, BODY | bad)
    assert (status, error["code"]) == (400, "VALIDATION_ERROR")
    assert not SitePage.objects.exists()


@pytest.mark.parametrize("field", ["slug", "title", "body_md", "status"])
def test_patch_null_for_required_field_is_400(owner_client: Client, field: str) -> None:
    page = make_page()
    status, error = send(owner_client, "patch", f"{URL}/{page.pk}", {field: None})
    assert (status, error["code"]) == (400, "VALIDATION_ERROR")


@pytest.mark.parametrize("param", ["q", "status"])
def test_nul_in_list_query_is_400(owner_client: Client, param: str) -> None:
    make_page()
    r = owner_client.get(URL, {param: "a\x00"})
    assert (r.status_code, r.json()["code"]) == (400, "VALIDATION_ERROR")
    assert [e["field"] for e in r.json()["details"]["errors"]] == [param]


@pytest.mark.parametrize("field", ["title", "body_md", "seo_title", "seo_description"])
def test_nul_in_text_field_is_400_on_create_and_patch(owner_client: Client, field: str) -> None:
    page = make_page()
    for method, url, body in (
        ("post", URL, BODY | {"slug": "moi", field: "a\x00b"}),
        ("patch", f"{URL}/{page.pk}", {field: "a\x00b"}),
    ):
        status, error = send(owner_client, method, url, body)
        assert (status, error["code"]) == (400, "VALIDATION_ERROR"), method
        assert [e["field"] for e in error["details"]["errors"]] == [field], method
    assert list(SitePage.objects.values_list("title", flat=True)) == ["Câu chuyện"]
    assert audits() == []


def test_body_keeps_leading_whitespace(owner_client: Client) -> None:
    status, page = send(owner_client, "post", URL, BODY | {"body_md": "    mã\n"})
    assert (status, page["body_md"]) == (201, "    mã\n")


@pytest.mark.parametrize("client_name", ["owner_client", "workshop_client"])
def test_both_roles_can_read(request: pytest.FixtureRequest, client_name: str) -> None:
    client: Client = request.getfixturevalue(client_name)
    page = make_page("b-trang", status=PageStatus.PUBLISHED)
    make_page("a-trang", title="Vùng quế")

    data = client.get(URL).json()
    assert (data["total"], [p["slug"] for p in data["items"]]) == (2, ["a-trang", "b-trang"])
    assert [p["slug"] for p in client.get(URL, {"status": "DRAFT"}).json()["items"]] == ["a-trang"]
    assert [p["slug"] for p in client.get(URL, {"q": "Vùng"}).json()["items"]] == ["a-trang"]
    assert client.get(f"{URL}/{page.pk}").json()["body_md"] == "Nội dung"
    assert client.get(f"{URL}/999999").status_code == 404


def test_workshop_cannot_write(workshop_client: Client) -> None:
    page = make_page()
    assert send(workshop_client, "post", URL, BODY | {"slug": "moi"})[0] == 403
    assert send(workshop_client, "patch", f"{URL}/{page.pk}", {"title": "Khác"})[0] == 403
    page.refresh_from_db()
    assert (SitePage.objects.count(), page.title) == (1, "Câu chuyện")
    assert audits() == []


def test_anonymous_is_401(client: Client) -> None:
    page = make_page()
    assert client.get(URL).status_code == 401
    assert client.get(f"{URL}/{page.pk}").status_code == 401
    assert send(client, "post", URL, BODY)[0] == 401
    assert send(client, "patch", f"{URL}/{page.pk}", {"title": "Khác"})[0] == 401
