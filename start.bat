@echo off
setlocal
cd /d "%~dp0"
title Quartier General
echo ==========================================
echo       QUARTIER GENERAL - DEMARRAGE
echo ==========================================
where node >nul 2>nul
if errorlevel 1 (echo [ERREUR] Node.js est introuvable. & pause & exit /b 1)
if not exist package.json (echo [ERREUR] Place start.bat a cote de package.json. & pause & exit /b 1)
if not exist node_modules (echo [INFO] Installation des dependances... & call npm.cmd install --ignore-scripts)
if errorlevel 1 (echo [ERREUR] Installation npm impossible. & pause & exit /b 1)
if not exist node_modules\@modelcontextprotocol\sdk\package.json (
  echo [INFO] Installation des nouveautes MCP...
  call npm.cmd install --ignore-scripts
  if errorlevel 1 (echo [ERREUR] Impossible d'installer les dependances MCP. Verifie ta connexion Internet. & pause & exit /b 1)
)
if exist node_modules\electron\dist\electron.exe if exist node_modules\electron\dist\version goto electron_ok
echo [INFO] Telechargement d'Electron...
node node_modules\electron\install.js
if exist node_modules\electron\dist\electron.exe if exist node_modules\electron\dist\version goto electron_ok
echo [INFO] Decompression d'Electron, patiente une minute...
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ErrorActionPreference='Stop'; $v=(Get-Content 'node_modules\electron\package.json' -Raw | ConvertFrom-Json).version; $z=Get-ChildItem (Join-Path $env:LOCALAPPDATA 'electron\Cache') -Filter ('electron-v'+$v+'-win32-x64.zip') -Recurse | Select-Object -First 1; if(-not $z){Write-Host 'Archive Electron introuvable.'; exit 2}; Expand-Archive -LiteralPath $z.FullName -DestinationPath 'node_modules\electron\dist' -Force"
if errorlevel 1 (echo [ERREUR] Impossible d'installer Electron. Envoie une capture de cette fenetre. & pause & exit /b 1)
:electron_ok
<nul set /p="electron.exe">node_modules\electron\path.txt
node -e "fetch('http://127.0.0.1:11434/api/tags').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" >nul 2>nul
if errorlevel 1 (echo [INFO] Ollama ne repond pas. Tentative de demarrage... & start "Ollama" /min ollama serve & timeout /t 3 /nobreak >nul)
echo Lancement de Quartier General...
call npm.cmd run dev
if errorlevel 1 (echo [ERREUR] QG s'est arrete. Consulte les messages ci-dessus.)
pause
