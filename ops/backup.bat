@echo off
cd /d D:\dsh\ai-platform
"C:\Program Files\nodejs\node.exe" "D:\dsh\ai-platform\ops\backup-db.js" >> "D:\dsh\ai-platform\ops\backup.log" 2>&1
