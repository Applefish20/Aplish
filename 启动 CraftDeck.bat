@echo off
cd /d "%~dp0"
if exist "CraftDeck.exe" (
  start "" "CraftDeck.exe"
) else (
  echo CraftDeck.exe not found.
  pause
)
