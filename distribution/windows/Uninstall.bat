@echo off
setlocal DisableDelayedExpansion
echo PAIR: Checking the bundled runtime...
set "PAIR_BUNDLED_NODE=%~dp0node.exe"
if not exist "%PAIR_BUNDLED_NODE%" goto :node_error
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -NonInteractive -Command "$ErrorActionPreference='Stop'; $s=[IO.File]::OpenRead($env:PAIR_BUNDLED_NODE); try { $h=[Security.Cryptography.SHA256]::Create(); try { if ([BitConverter]::ToString($h.ComputeHash($s)).Replace('-','') -ne '86fc4785327db5f5c7558dc6156c543b433c313e813a222e088086222ab4afa6') { exit 1 } } finally { $h.Dispose() } } finally { $s.Dispose() }"
if errorlevel 1 goto :node_error
"%PAIR_BUNDLED_NODE%" "%~dp0pair-carrier.mjs" web --uninstall %*
:result
set "PAIR_EXIT=%ERRORLEVEL%"
if not "%PAIR_EXIT%"=="0" if /I not "%CI%"=="true" pause
exit /b %PAIR_EXIT%
:node_error
echo PAIR bundled official Node.js is missing or failed checksum. Obtain the approved complete package; contact IT if blocked.
if /I not "%CI%"=="true" pause
exit /b 1
