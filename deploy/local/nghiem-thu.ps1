# Chạy bản nghiệm thu trên máy Windows bằng Docker Desktop. Hướng dẫn: docs/huong-dan/nghiem-thu-local.md
#
#   powershell -ExecutionPolicy Bypass -File deploy\local\nghiem-thu.ps1             bật (hoặc cập nhật)
#   ... nghiem-thu.ps1 dung          dừng, giữ dữ liệu
#   ... nghiem-thu.ps1 xoa           dừng và xoá dữ liệu nghiệm thu (hỏi xác nhận; -DongY để khỏi hỏi)
#   ... nghiem-thu.ps1 trang-thai    xem các phần đang chạy
#   ... nghiem-thu.ps1 nhat-ky       100 dòng nhật ký cuối, dùng khi báo lỗi
#
# File này phải lưu UTF-8 có BOM, nếu không Windows PowerShell 5.1 đọc sai tiếng Việt.
param(
    [ValidateSet("chay", "dung", "xoa", "trang-thai", "nhat-ky")]
    [string]$Lenh = "chay",
    [switch]$DongY,
    [switch]$AnMatKhau      # không in mật khẩu ra màn hình (khi nhật ký được lưu lại)
)

# Docker ghi tiến trình ra stderr: không để PowerShell coi đó là lỗi, chỉ xét mã thoát.
$ErrorActionPreference = "Continue"
try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch {}

$deploy = Split-Path -Parent $PSScriptRoot
$secretFile = Join-Path $PSScriptRoot ".env"   # nằm trong .gitignore

function Stop-WithMessage([string]$Message) {
    Write-Host ""
    Write-Host "LỖI: $Message" -ForegroundColor Red
    exit 1
}

if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
    # Cửa sổ mở từ trước khi cài Docker Desktop chưa có docker trong PATH.
    $dockerBin = Join-Path $env:ProgramFiles "Docker\Docker\resources\bin"
    if (Test-Path (Join-Path $dockerBin "docker.exe")) { $env:Path = "$env:Path;$dockerBin" }
    else { Stop-WithMessage "Không thấy Docker. Cài Docker Desktop, mở nó lên rồi chạy lại." }
}
docker version --format "{{.Server.Version}}" 2>$null | Out-Null
if ($LASTEXITCODE -ne 0) {
    Stop-WithMessage "Docker Desktop chưa chạy. Mở Docker Desktop, chờ chữ 'Engine running' rồi chạy lại."
}

function Read-SecretFile {
    $values = @{}
    if (Test-Path -LiteralPath $secretFile) {
        foreach ($line in Get-Content -LiteralPath $secretFile -Encoding UTF8) {
            if ($line -match '^\s*([A-Z_]+)\s*=\s*(.*?)\s*$') { $values[$Matches[1]] = $Matches[2] }
        }
    }
    return $values
}

function New-Password {
    # Bỏ các ký tự dễ nhìn nhầm: 0 O 1 l I.
    $alphabet = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789"
    $bytes = New-Object byte[] 14
    $random = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    $random.GetBytes($bytes)
    $random.Dispose()
    return -join ($bytes | ForEach-Object { $alphabet[$_ % $alphabet.Length] })
}

$settings = Read-SecretFile
foreach ($name in "VYC_WEB_PORT", "VYC_API_PORT", "VYC_DB_PORT") {
    if ($settings[$name]) { Set-Item -Path "env:$name" -Value $settings[$name] }
}
$webPort = if ($env:VYC_WEB_PORT) { $env:VYC_WEB_PORT } else { "4321" }
$apiPort = if ($env:VYC_API_PORT) { $env:VYC_API_PORT } else { "8000" }

# Tên project riêng: lệnh «xoa» chỉ đụng volume của bản nghiệm thu.
$composeArgs = @(
    "compose", "-p", "vyc-local",
    "--env-file", (Join-Path $deploy "env\dev-defaults"),
    "-f", (Join-Path $deploy "compose.yml"),
    "-f", (Join-Path $deploy "compose.dev.yml")
)

function Invoke-Compose {
    & docker @composeArgs @args
}

function Invoke-Step([string]$Title, [scriptblock]$Action) {
    Write-Host ""
    Write-Host "== $Title" -ForegroundColor Cyan
    & $Action
    if ($LASTEXITCODE -ne 0) {
        Stop-WithMessage "Bước «$Title» không thành công. Chạy lệnh nhat-ky rồi gửi kết quả cho đội."
    }
}

switch ($Lenh) {
    "dung" {
        Invoke-Step "Dừng (giữ dữ liệu)" { Invoke-Compose stop }
        exit 0
    }
    "xoa" {
        if (-not $DongY) {
            Write-Host "Sẽ xoá TOÀN BỘ dữ liệu nghiệm thu: phiếu, người bán, giá, ảnh đã nhập trên bản này." -ForegroundColor Yellow
            $answer = Read-Host "Gõ chữ xoa để đồng ý"
            if ($answer -ne "xoa") { Write-Host "Không xoá gì."; exit 0 }
        }
        Invoke-Step "Dừng và xoá dữ liệu nghiệm thu" { Invoke-Compose down --volumes --remove-orphans }
        exit 0
    }
    "trang-thai" {
        Invoke-Compose ps --all
        exit $LASTEXITCODE
    }
    "nhat-ky" {
        Invoke-Compose logs --tail 100 --no-color
        exit $LASTEXITCODE
    }
}

# ---- chay -------------------------------------------------------------------------------------

$changed = $false
foreach ($name in "NT_OWNER_PASSWORD", "NT_WORKSHOP_PASSWORD") {
    if (-not $settings[$name]) { $settings[$name] = New-Password; $changed = $true }
}
if ($changed) {
    $lines = $settings.Keys | Sort-Object | ForEach-Object { "$_=$($settings[$_])" }
    # UTF-8 không BOM, xuống dòng kiểu Windows.
    [System.IO.File]::WriteAllLines($secretFile, [string[]]$lines)
}

Invoke-Step "Bật hệ thống (lần đầu tải vài trăm MB, có thể mất 5-10 phút)" {
    # Tạo lại backend và frontend để nhận mã mới, chạy lại migrate và cài gói. Dữ liệu giữ nguyên.
    Invoke-Compose up --detach --wait --wait-timeout 900 --force-recreate backend frontend
}

# Mật khẩu đi qua biến môi trường, không nằm trên dòng lệnh.
$env:NT_OWNER_PASSWORD = $settings["NT_OWNER_PASSWORD"]
$env:NT_WORKSHOP_PASSWORD = $settings["NT_WORKSHOP_PASSWORD"]
Invoke-Step "Tạo hai tài khoản nghiệm thu" {
    Invoke-Compose exec -T -e NT_OWNER_PASSWORD -e NT_WORKSHOP_PASSWORD backend sh -c "/venv/bin/python manage.py shell < /local/tao_tai_khoan.py"
}
Remove-Item env:NT_OWNER_PASSWORD, env:NT_WORKSHOP_PASSWORD

Invoke-Step "Nạp sản phẩm mẫu" {
    Invoke-Compose exec -T backend sh -c "/venv/bin/python manage.py shell < /ci/seed_catalog.py"
}
Invoke-Step "Nạp người bán, khách và giá mẫu" {
    Invoke-Compose exec -T backend sh -c "/venv/bin/python manage.py shell < /local/du_lieu_mau.py"
}

Write-Host ""
Write-Host "HỆ THỐNG ĐÃ SẴN SÀNG" -ForegroundColor Green
Write-Host "  Trang chủ website : http://localhost:$webPort/"
Write-Host "  Trang quản lý     : http://localhost:$webPort/quan-ly"
Write-Host "  Kiểm tra máy chủ  : http://localhost:$apiPort/api/health"
Write-Host ""
if ($AnMatKhau) { $shown = @{ chu = "(ẩn)"; xuong = "(ẩn)" } }
else { $shown = @{ chu = $settings["NT_OWNER_PASSWORD"]; xuong = $settings["NT_WORKSHOP_PASSWORD"] } }
Write-Host "  Vai chủ       tên đăng nhập: chu      mật khẩu: $($shown.chu)"
Write-Host "  Vai nhân viên tên đăng nhập: xuong    mật khẩu: $($shown.xuong)"
Write-Host ""
Write-Host "  Mật khẩu lưu ở: $secretFile"
Write-Host "  Dùng địa chỉ localhost (gõ 127.0.0.1 sẽ không đăng nhập và lưu được)."
