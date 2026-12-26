@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo Starting Language Lecture Web Player (using config.json)...
node server.js
pause
