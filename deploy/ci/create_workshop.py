"""Tài khoản WORKSHOP cho e2e ở job CI `lighthouse`. Chạy trong container backend:

    WORKSHOP_PASSWORD=... manage.py shell < deploy/ci/create_workshop.py

Chạy lại được: đã có tài khoản thì đặt lại mật khẩu theo biến môi trường.
Chỉ dùng cho CI/dev, không bao giờ cho prod.
"""

import os

from accounts.models import User
from core.roles import Role

USERNAME = "e2e-xuong"
password = os.environ.get("WORKSHOP_PASSWORD", "")

if len(password) < 8:
    raise SystemExit("create_workshop: thiếu WORKSHOP_PASSWORD (từ 8 ký tự)")
user = User.objects.filter(username=USERNAME).first()
if user is None:
    User.objects.create_user(USERNAME, password, full_name="Xưởng E2E", role=Role.WORKSHOP)
    print(f"create_workshop: đã tạo {USERNAME}")
elif user.role != Role.WORKSHOP:
    raise SystemExit(f"create_workshop: {USERNAME} đã tồn tại với vai khác WORKSHOP")
else:
    user.set_password(password)
    user.save(update_fields=["password"])
    print(f"create_workshop: đã có {USERNAME}, đặt lại mật khẩu")
