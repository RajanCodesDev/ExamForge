#!/bin/bash
# ExamForge Web Launcher - Linux/WSL wrapper
# Launch with: ./script.sh or bash script.sh
#
# This script launches the ExamForge web app via Vite dev server.
# SQLite DB persists in the project root data/ directory.

# Use the directory where this script lives as the project root
PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# Replace this shell with the main launcher so signals (Ctrl+C) reach it directly
exec bash "$PROJECT_ROOT/launch-examforge-web.sh" "$@"
