"""`manage.py seed_site_pages`: nạp nháp trang tĩnh ở DRAFT, chạy lại không đổi gì."""

from __future__ import annotations

from io import StringIO
from pathlib import Path

import pytest
from django.core.management import call_command
from django.core.management.base import CommandError

from accounts.models import User, UserStatus
from core.models import AuditLog
from core.roles import Role
from website.models import PageStatus, SitePage

pytestmark = pytest.mark.django_db

DRAFT_SLUGS = {
    "cau-chuyen",
    "chinh-sach-bao-mat",
    "chinh-sach-doi-tra",
    "chinh-sach-van-chuyen",
    "lien-he",
    "vung-que-van-yen",
}


def run(*args: str) -> str:
    out = StringIO()
    call_command("seed_site_pages", *args, stdout=out)
    return out.getvalue()


def write(directory: Path, name: str, text: str, *, encoding: str = "utf-8") -> None:
    (directory / name).write_text(text, encoding=encoding, newline="")


def draft(slug: str, body: str = "## Mục\n\nNội dung.") -> str:
    return f'---\nslug: {slug}\ntitle: "Tiêu đề"\n---\n\n{body}\n'


def test_repo_drafts_become_six_draft_pages_with_audit(owner: User) -> None:
    out = run()
    pages = {p.slug: p for p in SitePage.objects.all()}
    assert set(pages) == DRAFT_SLUGS
    assert {p.status for p in pages.values()} == {PageStatus.DRAFT}
    story = pages["cau-chuyen"]
    assert story.title == "Câu chuyện của chúng tôi"
    assert story.seo_title == "Câu chuyện của chúng tôi: từ đồi quế Văn Yên đến thành phẩm"
    assert story.seo_description is not None
    assert story.seo_description.startswith("Gia đình")
    assert story.body_md.startswith("## Quế từ một gia đình ở Văn Yên")
    logs = AuditLog.objects.filter(entity="site_page")
    assert {(log.action, log.user_id) for log in logs} == {("CREATE", owner.pk)}
    assert {log.entity_id for log in logs} == {p.pk for p in pages.values()}
    assert "Tạo 6 trang, bỏ qua 0 trang" in out


def test_second_run_changes_nothing(owner: User) -> None:
    run()
    before = list(SitePage.objects.order_by("slug").values())
    out = run("--dir", "docs/noi-dung-trang")  # tính từ gốc repo dù đang đứng ở backend/
    assert list(SitePage.objects.order_by("slug").values()) == before
    assert AuditLog.objects.filter(entity="site_page").count() == 6
    assert "Tạo 0 trang, bỏ qua 6 trang" in out


def test_existing_page_is_reported_and_not_overwritten(owner: User, tmp_path: Path) -> None:
    SitePage.objects.create(
        slug="lien-he", title="Sếp đã sửa", body_md="Giữ nguyên", status=PageStatus.PUBLISHED
    )
    write(tmp_path, "lien-he.md", draft("lien-he"))
    write(tmp_path, "moi.md", draft("moi"))
    write(tmp_path, "README.md", "# Không phải trang")
    out = run("--dir", str(tmp_path))
    kept = SitePage.objects.get(slug="lien-he")
    assert (kept.title, kept.body_md, kept.status) == ("Sếp đã sửa", "Giữ nguyên", "PUBLISHED")
    assert "Bỏ qua «lien-he»" in out
    assert "Đã tạo nháp «moi»" in out
    assert SitePage.objects.count() == 2


def test_bom_crlf_quotes_and_empty_seo_field(owner: User, tmp_path: Path) -> None:
    text = '---\nslug: moi\ntitle: "Quế \\"loại 1\\": vỏ"\nseo_title:\n---\n\nDòng 1\n\n---\n'
    write(tmp_path, "moi.md", text.replace("\n", "\r\n"), encoding="utf-8-sig")
    run("--dir", str(tmp_path))
    page = SitePage.objects.get()
    assert page.title == 'Quế "loại 1": vỏ'
    assert (page.seo_title, page.seo_description) == (None, None)
    assert page.body_md == "Dòng 1\n\n---"


@pytest.mark.parametrize(
    "bad",
    [
        "Không có front-matter",
        "---\nslug: sai\ntitle: A\n",
        "---\nslug: sai\n---\n\nThân",
        "---\nslug: Sai Slug\ntitle: A\n---\n\nThân",
        "---\nslug: sai\ntitle: A\nstatus: PUBLISHED\n---\n\nThân",
        "---\nslug: sai\nslug: sai-2\ntitle: A\n---\n\nThân",
        '---\nslug: sai\ntitle: "A\n---\n\nThân',
        f"---\nslug: sai\ntitle: A\nseo_title: {'x' * 71}\n---\n\nThân",
        draft("sai", body=""),
        draft("sai", body="a\x00b"),
        draft("san-pham"),  # slug dành riêng: service từ chối sau khi a.md đã tạo
        draft("dau-tien"),  # trùng slug với a.md
    ],
)
def test_one_bad_file_creates_nothing(owner: User, tmp_path: Path, bad: str) -> None:
    write(tmp_path, "a.md", draft("dau-tien"))
    write(tmp_path, "b.md", bad)
    with pytest.raises(CommandError, match=r"b\.md"):
        run("--dir", str(tmp_path))
    assert not SitePage.objects.exists()
    assert not AuditLog.objects.filter(entity="site_page").exists()


def test_actor_is_first_active_owner(db: None, tmp_path: Path) -> None:
    User.objects.create_user("xuong", "pw-123456", full_name="X", role=Role.WORKSHOP)
    User.objects.create_user(
        "cu", "pw-123456", full_name="Cũ", role=Role.OWNER, status=UserStatus.INACTIVE
    )
    first = User.objects.create_user("chu", "pw-123456", full_name="Chủ", role=Role.OWNER)
    User.objects.create_user("chu2", "pw-123456", full_name="Chủ 2", role=Role.OWNER)
    write(tmp_path, "a.md", draft("moi"))
    run("--dir", str(tmp_path))
    assert AuditLog.objects.get(entity="site_page").user_id == first.pk


def test_without_owner_fails(db: None, tmp_path: Path) -> None:
    write(tmp_path, "a.md", draft("moi"))
    with pytest.raises(CommandError, match="create_owner"):
        run("--dir", str(tmp_path))
    assert not SitePage.objects.exists()


@pytest.mark.parametrize("subdir", ["khong-co", ""])
def test_missing_or_empty_directory_fails(owner: User, tmp_path: Path, subdir: str) -> None:
    with pytest.raises(CommandError, match="hư mục"):
        run("--dir", str(tmp_path / subdir))
