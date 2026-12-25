@echo off
setlocal EnableExtensions
chcp 65001 >nul 2>&1

set "SCRIPT_DIR=%~dp0"
set "LAUNCHER="
if exist "%SCRIPT_DIR%lab_launcher.py" set "LAUNCHER=%SCRIPT_DIR%lab_launcher.py"
if not defined LAUNCHER if exist "%SCRIPT_DIR%scripts\lab_launcher.py" set "LAUNCHER=%SCRIPT_DIR%scripts\lab_launcher.py"
if not defined LAUNCHER goto :no_launcher

set "PYCMD="
py -3.12 --version >nul 2>&1
if not errorlevel 1 set "PYCMD=py -3.12"
if not defined PYCMD (
    where python >nul 2>&1
    if not errorlevel 1 set "PYCMD=python"
)
if not defined PYCMD (
    py -3 --version >nul 2>&1
    if not errorlevel 1 set "PYCMD=py -3"
)
if not defined PYCMD goto :no_python

set "PYTHONUTF8=1"
%PYCMD% -X utf8 "%LAUNCHER%" %*
set "RC=%ERRORLEVEL%"
if not "%RC%"=="0" goto :failed
endlocal
exit /b 0

:no_launcher
echo [ERROR] Could not find lab_launcher.py in "%SCRIPT_DIR%" or "%SCRIPT_DIR%scripts\".
echo [错误] 未找到 lab_launcher.py，请确认文件完整。
pause
endlocal
exit /b 1

:no_python
echo.
echo [ERROR] Python 3.10+ (recommended: Python 3.12) was not found.
echo [错误] 未检测到 Python 3 环境，请先安装 Python 3.12 并勾选 "Add python.exe to PATH":
echo         https://www.python.org/downloads/
echo.
pause
endlocal
exit /b 1

:failed
echo.
echo [ERROR] Workbench launcher exited with code %RC%.
echo [提示] 可尝试运行 "%~nx0 --check" 查看详细环境诊断。
pause
endlocal
exit /b %RC%
