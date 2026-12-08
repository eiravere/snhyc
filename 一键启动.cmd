@echo off
chcp 65001 >nul
if not exist "%~dp0程序本体\环境.cmd" (
 echo 未找到程序本体，请保持 gh 文件夹完整。
 pause
 exit /b 1
)
call "%~dp0程序本体\环境.cmd"
if errorlevel 1 (pause & exit /b 1)
"%~dp0程序本体\runtime\node\node.exe" "%~dp0程序本体\scripts\one-click.mjs"
set "RESULT=%ERRORLEVEL%"
echo.
pause
exit /b %RESULT%
