@echo off
cd /d "%~dp0..\.."
node deployment\vps\preview.mjs
pause
