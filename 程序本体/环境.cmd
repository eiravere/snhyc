@echo off
chcp 65001 >nul
set "SHINIAN_APP=%~dp0"
for %%I in ("%~dp0..\服务器数据") do set "DATA_DIR=%%~fI"
set "SHINIAN_STATE_DIR=%DATA_DIR%\运行状态"
set "SHINIAN_CONFIG_DIR=%DATA_DIR%\配置"
set "CHROMIUM_PATH=%~dp0runtime\edge\msedge.exe"
set "CLOUDFLARED_PATH=%~dp0runtime\cloudflared.exe"
set "PATH=%~dp0runtime\node;%PATH%"
set "PUBLIC_ORIGIN="
set "PORT=8080"
cd /d "%~dp0"
if not exist "%DATA_DIR%\shinian.sqlite" (
 echo 未找到服务器数据，请将“程序本体”和“服务器数据”放在同一个父文件夹下。
 exit /b 1
)
exit /b 0
