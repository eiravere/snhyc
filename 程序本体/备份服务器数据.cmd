@echo off
chcp 65001 >nul
call "%~dp0环境.cmd"
if errorlevel 1 (pause & exit /b 1)
"%~dp0runtime\node\node.exe" "%~dp0scripts\portable-backup.mjs"
set "RESULT=%ERRORLEVEL%"
pause
exit /b %RESULT%
