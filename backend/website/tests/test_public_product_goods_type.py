"""`goods_type_name` trên API sản phẩm công khai: nhãn loại hàng của thẻ sản phẩm."""

from __future__ import annotations

from typing import Any

import pytest
from django.db import connection
from django.test import Client
from django.test.utils import CaptureQueriesContext

from catalog.models import GoodsType, SlugRedirect
from catalog.tests.conftest import make_product

pytestmark = pytest.mark.django_db

LIST_URL = "/api/public/products"


def test_list_and_detail_return_goods_type_name(client: Client, goods_type: GoodsType) -> None:
    other = GoodsType.objects.exclude(pk=goods_type.pk).order_by("pk")[0]
    make_product(goods_type, sku="A", slug="a")
    make_product(other, sku="B", slug="b")

    items: list[dict[str, Any]] = client.get(LIST_URL).json()
    assert {p["slug"]: p["goods_type_name"] for p in items} == {
        "a": goods_type.name,
        "b": other.name,
    }
    assert client.get(f"{LIST_URL}/b").json()["goods_type_name"] == other.name


def test_old_slug_returns_goods_type_name(client: Client, goods_type: GoodsType) -> None:
    product = make_product(goods_type, sku="A", slug="a")
    SlugRedirect.objects.create(old_slug="a-cu", product=product)

    assert client.get(f"{LIST_URL}/a-cu").json()["goods_type_name"] == goods_type.name


@pytest.mark.parametrize("name", ["", "   "])
def test_blank_goods_type_name_is_null(client: Client, goods_type: GoodsType, name: str) -> None:
    GoodsType.objects.filter(pk=goods_type.pk).update(name=name)
    make_product(goods_type, sku="A", slug="a")

    assert client.get(LIST_URL).json()[0]["goods_type_name"] is None
    assert client.get(f"{LIST_URL}/a").json()["goods_type_name"] is None


def test_list_loads_goods_type_in_the_product_query(client: Client, goods_type: GoodsType) -> None:
    for i in range(3):
        make_product(goods_type, sku=f"SKU{i}", slug=f"sp-{i}")

    with CaptureQueriesContext(connection) as ctx:
        assert len(client.get(LIST_URL).json()) == 3

    # Loại hàng đi cùng câu đọc sản phẩm (join), không đọc lại cho từng sản phẩm.
    reads = [q["sql"] for q in ctx.captured_queries if '"goods_type"' in q["sql"]]
    assert len(reads) == 1
    assert 'FROM "product"' in reads[0]
