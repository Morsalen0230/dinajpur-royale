@echo off
title Dinajpur Royale - Godot 4.4 Editor
cd /d "%~dp0"
start "" "%LOCALAPPDATA%\Programs\Godot4\Godot_v4.4-stable_win64.exe" --editor --path . --rendering-driver opengl3
