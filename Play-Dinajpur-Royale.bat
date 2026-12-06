@echo off
title Dinajpur Royale - Play Game
cd /d "%~dp0"
start "" "%LOCALAPPDATA%\Programs\Godot4\Godot_v4.4-stable_win64.exe" --path . --rendering-driver opengl3
