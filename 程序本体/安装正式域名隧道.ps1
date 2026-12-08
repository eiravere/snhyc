$ErrorActionPreference='Stop'
$appDir=$PSScriptRoot
$dataDir=Join-Path (Split-Path $appDir -Parent) '服务器数据'
$identity=[Security.Principal.WindowsIdentity]::GetCurrent()
if(-not ([Security.Principal.WindowsPrincipal]$identity).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)){throw '请右键“在新电脑安装正式域名.cmd”，选择以管理员身份运行'}
$existing=Get-Service -Name cloudflared -ErrorAction SilentlyContinue
if($existing){Write-Host '本机已有 cloudflared 服务，未覆盖。请确认它连接的是时念域名。';exit 0}
$token=(Get-Content -LiteralPath (Join-Path $dataDir '配置\tunnel-token.txt') -Raw).Trim()
# Use a stable system path so the Windows service does not depend on a USB drive.
$installDir=Join-Path $env:ProgramData 'ShinianTunnel'
New-Item -ItemType Directory -Path $installDir -Force | Out-Null
$exe=Join-Path $installDir 'cloudflared.exe'
Copy-Item -LiteralPath (Join-Path $appDir 'runtime\cloudflared.exe') -Destination $exe
& $exe service install $token
if($LASTEXITCODE -ne 0){throw '隧道服务安装失败'}
Start-Service cloudflared
Write-Host '正式域名隧道已安装并启动。接着双击启动内测.cmd。'
