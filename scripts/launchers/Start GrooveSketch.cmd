@echo off
setlocal
cd /d "%~dp0"

if not exist "GrooveSketch.exe" (
  echo GrooveSketch.exe is missing from this release bundle. >&2
  exit /b 1
)

"GrooveSketch.exe" --urls "http://127.0.0.1:5080" --LocalApp:OpenBrowserOnStart=true
