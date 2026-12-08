@echo off
chcp 65001 >nul
if not exist "%~dp0程序本体\环境.cmd" (
 echo 未找到程序本体，请保持 gh 文件夹完整。
 pause
 exit /b 1
)
call "%~dp0程序本体\环境.cmd"
if errorlevel 1 (pause & exit /b 1)
set "SHINIAN_TUNNEL_MODE=local"
set "PUBLIC_ORIGIN="
echo ====================================================
echo   时念文化 · 纯本机启动模式（不启用内网穿透）
echo   用户端地址：http://127.0.0.1:8080
echo   新版UI预览：http://127.0.0.1:8080/preview
echo   主播工作台：http://127.0.0.1:8080/anchor
echo   管理后台：  http://127.0.0.1:8080/admin
echo   关闭此窗口或按 Ctrl+C 即可停止服务
echo ====================================================
start "" "http://127.0.0.1:8080"
"%~dp0程序本体\runtime\node\node.exe" "%~dp0程序本体\server.mjs"
set "RESULT=%ERRORLEVEL%"
pause
exit /b %RESULT%
