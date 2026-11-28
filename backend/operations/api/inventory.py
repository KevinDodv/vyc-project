"""Router `/api/v1/inventory` và `/api/v1/stocktakes` (TK mục 9: tồn kho, kiểm kê).

Endpoint thêm ở task sau của đợt 2.
"""

from __future__ import annotations

from ninja import Router

router = Router(tags=["Kho"])
stocktakes_router = Router(tags=["Kho"])
