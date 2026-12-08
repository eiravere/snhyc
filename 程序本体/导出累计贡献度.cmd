@echo off
chcp 65001 >nul
call "%~dp0环境.cmd"
if errorlevel 1 (pause & exit /b 1)
set /p "FROM=起始日期 YYYY-MM-DD："
set /p "TO=结束日期 YYYY-MM-DD："
"%~dp0runtime\node\node.exe" "%~dp0scripts\companion.mjs" --from "%FROM%" --to "%TO%"
pause
