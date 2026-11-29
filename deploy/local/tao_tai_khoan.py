"""Hai tài khoản nghiệm thu trên máy cá nhân. Chạy trong container backend:

    NT_OWNER_PASSWORD=... NT_WORKSHOP_PASSWORD=... manage.py shell < /local/tao_tai_khoan.py

Chạy lại được: đã có thì đặt lại mật khẩu theo biến môi trường. Không bao giờ cho prod.
"""

import os

from django.conf import settings

from accounts.models import User
from core.roles import Role

if settings.ENVIRONMENT != "dev":
    raise SystemExit("tao_tai_khoan: chỉ chạy ở ENVIRONMENT=dev")

for username, variable, full_name, role in (
    ("chu", "NT_OWNER_PASSWORD", "Chủ nghiệm thu", Role.OWNER),
    ("xuong", "NT_WORKSHOP_PASSWORD", "Xưởng nghiệm thu", Role.WORKSHOP),
):
    password = os.environ.get(variable, "")
    if len(password) < 8:
        raise SystemExit(f"tao_tai_khoan: {variable} phải từ 8 ký tự")
    user = User.objects.filter(username=username).first()
    if user is None:
        User.objects.create_user(username, password, full_name=full_name, role=role)
        print(f"tao_tai_khoan: đã tạo {username}")
    elif user.role != role:
        raise SystemExit(f"tao_tai_khoan: {username} đã tồn tại với vai khác")
    else:
        user.set_password(password)
        user.save(update_fields=["password"])
        print(f"tao_tai_khoan: đã có {username}, đặt lại mật khẩu")
