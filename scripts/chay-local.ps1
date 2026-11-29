# Bản local để review website (task #184, #189). Chạy nền bằng Docker, từ mã ĐÃ COMMIT (HEAD) của
# thư mục này; sửa chưa commit không ảnh hưởng bản đang chạy.
#
#   powershell -ExecutionPolicy Bypass -File scripts\chay-local.ps1               bật, theo commit mới nhất
#   ... chay-local.ps1 cap-nhat      như trên: đưa bản đang chạy lên commit mới nhất, giữ dữ liệu
#   ... chay-local.ps1 khoi-dong-lai khởi động lại khi bị kẹt, không đổi phiên bản mã
#   ... chay-local.ps1 dung          dừng, giữ dữ liệu
#   ... chay-local.ps1 trang-thai    xem các phần đang chạy
#   ... chay-local.ps1 nhat-ky       100 dòng nhật ký cuối
#
# Gọi lại deploy\local\nghiem-thu.ps1 (project compose vyc-local, tài khoản, dữ liệu mẫu), thêm
# bước nạp nháp trang tĩnh nếu commit đó đã có lệnh seed_site_pages.
#
# File này phải lưu UTF-8 có BOM, nếu không Windows PowerShell 5.1 đọc sai tiếng Việt.
param(
    [ValidateSet("chay", "cap-nhat", "khoi-dong-lai", "dung", "trang-thai", "nhat-ky")]
    [string]$Lenh = "chay"
)

$ErrorActionPreference = "Continue"
try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch {}

$root = Split-Path -Parent $PSScriptRoot
$nghiemThu = Join-Path $root "deploy\local\nghiem-thu.ps1"

# -AnMatKhau: màn hình có thể được ghi vào nhật ký. Mật khẩu xem trong deploy\local\.env.
& $nghiemThu $Lenh -AnMatKhau
if ($LASTEXITCODE -ne 0 -or @("chay", "cap-nhat") -notcontains $Lenh) { exit $LASTEXITCODE }

# nghiem-thu.ps1 chạy trong cùng tiến trình nên PATH, VYC_*_PORT và VYC_NGUON đã được đặt sẵn.
$source = $env:VYC_NGUON
$deploy = Join-Path $source "deploy"
$composeArgs = @(
    "compose", "-p", "vyc-local",
    "--env-file", (Join-Path $deploy "env\dev-defaults"),
    "-f", (Join-Path $deploy "compose.yml"),
    "-f", (Join-Path $deploy "compose.dev.yml")
)

$seedCommand = Join-Path $source "backend\website\management\commands\seed_site_pages.py"
if (Test-Path -LiteralPath $seedCommand) {
    Write-Host ""
    Write-Host "== Nạp nháp trang tĩnh (trang đã có thì giữ nguyên)" -ForegroundColor Cyan
    # Container backend không mount docs/: chép vào /tmp của container rồi nạp.
    & docker @composeArgs exec -T backend rm -rf /tmp/noi-dung-trang
    & docker @composeArgs cp (Join-Path $source "docs\noi-dung-trang") "backend:/tmp/noi-dung-trang"
    if ($LASTEXITCODE -eq 0) {
        & docker @composeArgs exec -T backend /venv/bin/python manage.py seed_site_pages --dir /tmp/noi-dung-trang
    }
    if ($LASTEXITCODE -ne 0) {
        # Phần này đang làm dở: lỗi ở đây không được chặn bản review.
        Write-Host "CẢNH BÁO: chưa nạp được nháp trang tĩnh, các phần khác vẫn chạy." -ForegroundColor Yellow
    }
}
exit 0
