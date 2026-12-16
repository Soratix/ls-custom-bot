@echo off
rem Lance le bot sur un PC Windows. La fenetre doit rester ouverte.
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js n'est pas installe : https://nodejs.org
  pause
  exit /b 1
)
if not exist .env (
  copy .env.example .env >nul
  echo Le fichier .env vient d'etre cree. Remplis DISCORD_TOKEN et GUILD_ID, enregistre, puis relance.
  notepad .env
  exit /b 0
)
if not exist node_modules call npm install
if errorlevel 1 goto erreur
if not exist dist call npm run build
if errorlevel 1 goto erreur
node index.js
:erreur
pause
