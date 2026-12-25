@echo off
title Expense Tracker - Server
cd /d "%~dp0backend"
echo Starting Expense Tracker server...
echo Make sure MongoDB is running (e.g. mongod or MongoDB service).
echo.
node server.js
pause
