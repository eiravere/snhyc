@echo off
chcp 65001 >nul
if not exist "%~dp0程序本体\环境.cmd" (
 echo 未找到程序本体，请保持 gh 文件夹完整。
 pause
 exit /b 1
)
call "%~dp0程序本体\环境.cmd"
if errorlevel 1 (pause & exit /b 1)
set "SHINIAN_TUNNEL_MODE=quick"
echo ====================================================
echo   时念文化 · 独立临时公网分享模式（不占用 snhyc.cn）
echo   将自动生成免费临时 HTTPS 链接，发给甲方或手机即可访问
echo   停止请双击：一键停止.cmd
echo ====================================================
"%~dp0程序本体\runtime\node\node.exe" "%~dp0程序本体\scripts\start.mjs"
set "RESULT=%ERRORLEVEL%"
echo.
pause
exit /b %RESULT%
