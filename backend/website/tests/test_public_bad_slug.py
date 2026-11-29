"""Slug rác trên URL công khai (NUL, ký tự điều khiển, sai khuôn) trả 404, không 500."""

from __future__ import annotations

import json
from typing import Any

import pytest
from django.test import Client

from website import services

pytestmark = pytest.mark.django_db

# Dạng đã mã hoá phần trăm, đúng như trình duyệt hay máy quét gửi lên.
BAD_PATHS = [
    "%00x",
    "x%00",
    "cau-chuyen%00",
    "cau%01chuyen",
    "cau-chuyen%0A",
    "cau-chuyen%7F",
    "Cau-Chuyen",
    "cau_chuyen",
    "-cau-chuyen",
    "c%C3%A2u",
    "a" * 121,
]


@pytest.mark.parametrize("path", BAD_PATHS)
@pytest.mark.parametrize("resource", ["pages", "products"])
def test_bad_public_slug_is_404(client: Client, resource: str, path: str) -> None:
    r = client.get(f"/api/public/{resource}/{path}")
    assert (r.status_code, json.loads(r.content)["code"]) == (404, "NOT_FOUND")


@pytest.mark.parametrize("code", ["%00", "TRA%00"])
def test_goods_type_with_nul_is_404(client: Client, code: str) -> None:
    r = client.get(f"/api/public/products?goods_type={code}")
    assert (r.status_code, json.loads(r.content)["code"]) == (404, "NOT_FOUND")


@pytest.mark.parametrize("slug", ["\x00x", "cau-chuyen\n", ""])
def test_bad_slug_never_reaches_database(django_assert_num_queries: Any, slug: str) -> None:
    with django_assert_num_queries(0):
        assert services.get_public_page(slug) is None
        assert services.get_public_product(slug) is None
