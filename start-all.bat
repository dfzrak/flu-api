@echo off
netstat -ano | findstr ":8080" | findstr "LISTENING" >nul
if errorlevel 1 (
  start "V免签收款服务" cmd /c "D:\dsh\payment-vmq\start-vmq.bat"
  timeout /t 8 /nobreak >nul
)
start "AI 集合平台" cmd /c "D:\dsh\ai-platform\start-platform.bat"
