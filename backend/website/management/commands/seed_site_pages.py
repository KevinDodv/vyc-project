"""`manage.py seed_site_pages [--dir docs/noi-dung-trang]`: nạp nháp trang tĩnh vào site_page.

Mỗi file `.md` (trừ README.md) gồm front-matter `slug`, `title`, `seo_title`, `seo_description`
và thân Markdown. Trang mới ở trạng thái DRAFT; slug đã có thì bỏ qua, không ghi đè. Một file sai
thì không tạo trang nào. audit_log ghi cho tài khoản OWNER đang dùng được tạo sớm nhất.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError, CommandParser
from django.db import transaction
from pydantic import ValidationError

from accounts.models import User, UserStatus
from core.errors import ApiError
from core.roles import Role
from website import services
from website.api.schemas.pages import SitePageIn
from website.models import SitePage

REPO_ROOT = Path(settings.BASE_DIR).parent
DEFAULT_DIR = "docs/noi-dung-trang"
FRONT_MATTER_KEYS = frozenset({"slug", "title", "seo_title", "seo_description"})
FENCE = "---"


class Command(BaseCommand):
    help = "Nạp nháp trang tĩnh từ file Markdown (tạo DRAFT, không ghi đè trang đã có)."

    def add_arguments(self, parser: CommandParser) -> None:
        parser.add_argument(
            "--dir",
            default=DEFAULT_DIR,
            help=f"Thư mục chứa file .md, tính từ thư mục hiện tại hoặc gốc repo ({DEFAULT_DIR}).",
        )

    def handle(self, *args: Any, **options: Any) -> None:
        pages = _read_pages(_resolve_dir(str(options["dir"])))
        actor = (
            User.objects.filter(role=Role.OWNER, status=UserStatus.ACTIVE).order_by("id").first()
        )
        if actor is None:
            raise CommandError("Chưa có tài khoản OWNER đang dùng: chạy create_owner trước")

        report: list[str] = []
        created = 0
        with transaction.atomic():
            for name, data in pages:
                if SitePage.objects.filter(slug=data.slug).exists():
                    report.append(f"Bỏ qua «{data.slug}»: đã có trang dùng đường dẫn này")
                    continue
                try:
                    services.create_site_page(data=data, actor=actor)
                except ApiError as exc:
                    raise CommandError(f"{name}: {exc.message}") from exc
                created += 1
                report.append(f"Đã tạo nháp «{data.slug}»")
        # In sau khi giao dịch xong để không báo «đã tạo» cho trang bị rollback.
        for line in report:
            self.stdout.write(line)
        self.stdout.write(
            self.style.SUCCESS(f"Tạo {created} trang, bỏ qua {len(pages) - created} trang")
        )


def _resolve_dir(raw: str) -> Path:
    for candidate in (Path(raw), REPO_ROOT / raw):
        if candidate.is_dir():
            return candidate
    raise CommandError(f"Không thấy thư mục «{raw}»")


def _read_pages(directory: Path) -> list[tuple[str, services.SitePageCreate]]:
    files = sorted(p for p in directory.glob("*.md") if p.name.lower() != "readme.md")
    if not files:
        raise CommandError(f"Thư mục «{directory}» không có file trang nào")
    pages: list[tuple[str, services.SitePageCreate]] = []
    seen: dict[str, str] = {}
    for path in files:
        data = _read_page(path)
        if data.slug in seen:
            raise CommandError(f"{path.name}: slug «{data.slug}» trùng với {seen[data.slug]}")
        seen[data.slug] = path.name
        pages.append((path.name, data))
    return pages


def _read_page(path: Path) -> services.SitePageCreate:
    """Đọc một file và kiểm bằng đúng schema của API tạo trang."""
    try:
        text = path.read_text(encoding="utf-8-sig")
    except (OSError, UnicodeDecodeError) as exc:
        raise CommandError(f"{path.name}: không đọc được file UTF-8 ({exc})") from exc
    if "\x00" in text:
        raise CommandError(f"{path.name}: file chứa ký tự NUL")
    lines = text.split("\n")
    if lines[0].rstrip() != FENCE:
        raise CommandError(f"{path.name}: thiếu front-matter mở đầu bằng «{FENCE}»")
    end = next((i for i in range(1, len(lines)) if lines[i].rstrip() == FENCE), None)
    if end is None:
        raise CommandError(f"{path.name}: front-matter không có dòng «{FENCE}» đóng")

    meta: dict[str, str] = {}
    for line in lines[1:end]:
        if not line.strip():
            continue
        key, sep, value = line.partition(":")
        key = key.strip()
        if not sep or key not in FRONT_MATTER_KEYS or key in meta:
            raise CommandError(f"{path.name}: dòng front-matter không hợp lệ «{line}»")
        meta[key] = _parse_value(path.name, value.strip())

    body = "\n".join(lines[end + 1 :]).lstrip("\n").rstrip()
    values: dict[str, Any] = {k: v for k, v in meta.items() if v} | {"body_md": body}
    try:
        payload = SitePageIn.model_validate(values)
    except ValidationError as exc:
        problems = "; ".join(f"{e['loc'][-1]}: {e['msg']}" for e in exc.errors())
        raise CommandError(f"{path.name}: {problems}") from exc
    return services.SitePageCreate(**payload.model_dump())


def _parse_value(name: str, value: str) -> str:
    """Giá trị trần hoặc trong nháy kép (thoát ký tự kiểu JSON)."""
    if not value.startswith('"'):
        return value
    try:
        parsed = json.loads(value)
    except json.JSONDecodeError as exc:
        raise CommandError(f"{name}: chuỗi trong nháy kép sai «{value}»") from exc
    return str(parsed)
