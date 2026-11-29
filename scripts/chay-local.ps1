# Bản local để review website (task #184). Chạy nền bằng Docker, mã nguồn lấy thẳng từ thư mục này.
#
#   powershell -ExecutionPolicy Bypass -File scripts\chay-local.ps1               bật hoặc cập nhật
#   ... chay-local.ps1 dung          dừng, giữ dữ liệu
#   ... chay-local.ps1 trang-thai    xem các phần đang chạy
#   ... chay-local.ps1 nhat-ky       100 dòng nhật ký cuối
#
# Gọi lại deploy\local\nghiem-thu.ps1 (project compose vyc-local, tài khoản, dữ liệu mẫu), thêm:
#   - frontend dò file thay đổi theo chu kỳ (bind mount trên Windows không phát sự kiện file);
#   - nạp nháp trang tĩnh nếu lệnh seed_site_pages đã có trong cây.
# Có migration mới thì chạy lại lệnh bật.
#
# File này phải lưu UTF-8 có BOM, nếu không Windows PowerShell 5.1 đọc sai tiếng Việt.
param(
    [ValidateSet("chay", "dung", "trang-thai", "nhat-ky")]
    [string]$Lenh = "chay"
)

$ErrorActionPreference = "Continue"
try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch {}

$root = Split-Path -Parent $PSScriptRoot
$deploy = Join-Path $root "deploy"
$nghiemThu = Join-Path $deploy "local\nghiem-thu.ps1"

# -AnMatKhau: màn hình có thể được ghi vào nhật ký. Mật khẩu xem trong deploy\local\.env.
& $nghiemThu $Lenh -AnMatKhau
if ($LASTEXITCODE -ne 0 -or $Lenh -ne "chay") { exit $LASTEXITCODE }

# nghiem-thu.ps1 chạy trong cùng tiến trình nên PATH và VYC_*_PORT đã được đặt sẵn.
$override = Join-Path $env:TEMP "vyc-local-do-file.yml"
$yaml = @"
services:
  frontend:
    environment:
      CHOKIDAR_USEPOLLING: "true"
      CHOKIDAR_INTERVAL: "1000"
"@
[System.IO.File]::WriteAllText($override, $yaml)

$composeArgs = @(
    "compose", "-p", "vyc-local",
    "--env-file", (Join-Path $deploy "env\dev-defaults"),
    "-f", (Join-Path $deploy "compose.yml"),
    "-f", (Join-Path $deploy "compose.dev.yml"),
    "-f", $override
)

Write-Host ""
Write-Host "== Bật tự cập nhật cho website" -ForegroundColor Cyan
& docker @composeArgs up --detach --wait --wait-timeout 900 frontend
if ($LASTEXITCODE -ne 0) {
    Write-Host "LỖI: website không khởi động được. Chạy lệnh nhat-ky để xem." -ForegroundColor Red
    exit 1
}

$seedCommand = Join-Path $root "backend\website\management\commands\seed_site_pages.py"
if (Test-Path -LiteralPath $seedCommand) {
    Write-Host ""
    Write-Host "== Nạp nháp trang tĩnh (trang đã có thì giữ nguyên)" -ForegroundColor Cyan
    # Container backend không mount docs/: chép vào /tmp của container rồi nạp.
    & docker @composeArgs exec -T backend rm -rf /tmp/noi-dung-trang
    & docker @composeArgs cp (Join-Path $root "docs\noi-dung-trang") "backend:/tmp/noi-dung-trang"
    if ($LASTEXITCODE -eq 0) {
        & docker @composeArgs exec -T backend /venv/bin/python manage.py seed_site_pages --dir /tmp/noi-dung-trang
    }
    if ($LASTEXITCODE -ne 0) {
        # Phần này đang làm dở: lỗi ở đây không được chặn bản review.
        Write-Host "CẢNH BÁO: chưa nạp được nháp trang tĩnh, các phần khác vẫn chạy." -ForegroundColor Yellow
    }
}
exit 0
