@echo off
chcp 65001 >nul
cd /d %~dp0
echo [1/2] 启动本地语音识别服务 (SenseVoiceSmall, 端口 8765, 预热约 15 秒)...
start "ASR 语音识别服务" cmd /k python asr_server.py
echo [2/2] 启动前端开发服务器 (端口 5173)...
start "前端服务" cmd /k npm run dev
timeout /t 3 /nobreak >nul
start http://localhost:5173
