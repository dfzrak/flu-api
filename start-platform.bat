@echo off
title AI Platform (Flu API)
cd /d D:\dsh\ai-platform
if not exist "web\dist\index.html" (
  echo Frontend build not found, building...
  call npm --prefix web run build
)
echo Starting AI platform at http://127.0.0.1:8787
echo Make sure One API is running at http://127.0.0.1:3000
echo Close this window to stop the platform.
node server\index.js
pause
