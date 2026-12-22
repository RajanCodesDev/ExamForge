#!/bin/bash
# ExamForge Web Launcher (Linux / WSL)
# Launch with: ./launch-examforge-web.sh  or  ./script.sh
#
# Requires: Node.js 20.19+ (or 22.12+), npm, and this project's node_modules

set -u

GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m' # No Color

# The project root is the directory this script lives in
PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# Bind all interfaces so WSL2's localhost relay can reach the server from Windows
VITE_BIND_HOST="0.0.0.0"
VITE_PORT="${VITE_PORT:-5173}"
# Use the IPv4 loopback directly (avoids localhost -> ::1 resolution issues)
VITE_URL="http://127.0.0.1:$VITE_PORT"
LOG_FILE="${TMPDIR:-/tmp}/examforge-dev-log.txt"
VITE_PID=""

#######################################
print_header() {
    echo -e "${GREEN}============================================================================${NC}"
    echo -e "${GREEN}Launching ExamForge Web...${NC}"
    echo -e "${GREEN}============================================================================${NC}"
    echo ""
}

#######################################
check_node() {
    if ! command -v node >/dev/null 2>&1; then
        echo -e "${RED}ERROR: Node.js is not installed or not in PATH.${NC}"
        exit 1
    fi

    local node_version node_major node_minor
    node_version="$(node --version 2>/dev/null)"
    echo "Node.js version: $node_version"

    node_major="$(echo "$node_version" | sed 's/^v//' | cut -d. -f1)"
    node_minor="$(echo "$node_version" | sed 's/^v//' | cut -d. -f2)"

    # Vite requires ^20.19.0 || >=22.12.0
    local supported=0
    if [ "$node_major" -eq 20 ] && [ "$node_minor" -ge 19 ] 2>/dev/null; then
        supported=1
    elif [ "$node_major" -ge 22 ] 2>/dev/null; then
        if [ "$node_major" -gt 22 ] || [ "$node_minor" -ge 12 ] 2>/dev/null; then
            supported=1
        fi
    fi

    if [ "$supported" -ne 1 ]; then
        echo -e "${YELLOW}WARNING: Vite requires Node.js 20.19+ or 22.12+. Current: $node_version${NC}"
        echo -e "${YELLOW}Continuing anyway, but may experience issues...${NC}"
    fi
}

#######################################
ensure_data_dir() {
    local data_dir="$PROJECT_ROOT/data"
    if [ ! -d "$data_dir" ]; then
        mkdir -p "$data_dir"
        echo "Created data directory: $data_dir"
    fi
}

#######################################
ensure_gitignore() {
    local gitignore="$PROJECT_ROOT/.gitignore"
    if [ -f "$gitignore" ]; then
        if ! grep -qE '^data/?[[:space:]]*$' "$gitignore" 2>/dev/null; then
            echo "data/" >> "$gitignore"
            echo "Added data/ to .gitignore"
        fi
    else
        echo "data/" > "$gitignore"
        echo "Created .gitignore with data/"
    fi
}

#######################################
check_node_modules() {
    if [ ! -d "$PROJECT_ROOT/node_modules" ]; then
        echo "Installing npm dependencies..."
        (cd "$PROJECT_ROOT" && npm install)
    fi
}

#######################################
port_is_open() {
    (exec 3<>"/dev/tcp/127.0.0.1/$VITE_PORT") 2>/dev/null
}

#######################################
open_browser() {
    local url="$1"
    # WSL: open in the Windows default browser
    if [ -n "${WSL_DISTRO_NAME:-}" ] || grep -qi microsoft /proc/version 2>/dev/null; then
        # Give WSL2's localhost relay a moment to pick up the new listener
        sleep 1
        if command -v cmd.exe >/dev/null 2>&1; then
            if cmd.exe /c start "" "$url" >/dev/null 2>&1; then
                return 0
            fi
        fi
        if command -v powershell.exe >/dev/null 2>&1; then
            if powershell.exe -NoProfile -Command "Start-Process '$url'" >/dev/null 2>&1; then
                return 0
            fi
        fi
    fi
    # Git Bash / MSYS / Cygwin on Windows
    case "$(uname -s 2>/dev/null)" in
        MINGW*|MSYS*|CYGWIN*)
            if command -v cmd.exe >/dev/null 2>&1; then
                if cmd.exe /c start "" "$url" >/dev/null 2>&1; then
                    return 0
                fi
            fi
            ;;
    esac
    if command -v xdg-open >/dev/null 2>&1; then
        xdg-open "$url" >/dev/null 2>&1 &
        return 0
    fi
    echo "Could not open a browser automatically."
    echo "Please open this URL manually: $url"
    return 1
}

#######################################
setup_lan() {
    local wsl_ip
    wsl_ip="$(hostname -I 2>/dev/null | awk '{print $1}')"
    if [ -z "$wsl_ip" ]; then return 0; fi
    if command -v cmd.exe >/dev/null 2>&1; then
        cmd.exe /c "netsh interface portproxy add v4tov4 listenport=$VITE_PORT listenaddress=0.0.0.0 connectport=$VITE_PORT connectaddress=$wsl_ip" >/dev/null 2>&1 || true
        cmd.exe /c "netsh advfirewall firewall add rule name=\"ExamForge $VITE_PORT\" dir=in action=allow protocol=TCP localport=$VITE_PORT" >/dev/null 2>&1 || true
    fi
}

#######################################
teardown_lan() {
    if command -v cmd.exe >/dev/null 2>&1; then
        cmd.exe /c "netsh interface portproxy delete v4tov4 listenport=$VITE_PORT listenaddress=0.0.0.0" >/dev/null 2>&1 || true
        cmd.exe /c "netsh advfirewall firewall delete rule name=\"ExamForge $VITE_PORT\"" >/dev/null 2>&1 || true
    fi
}
kill_tree() {
    local pid="$1" sig="${2:-TERM}" child
    for child in $(ps -o pid= --ppid "$pid" 2>/dev/null); do
        kill_tree "$child" "$sig"
    done
    kill -"$sig" "$pid" 2>/dev/null || true
}

#######################################
cleanup() {
    teardown_lan
    if [ -n "$VITE_PID" ] && kill -0 "$VITE_PID" 2>/dev/null; then
        echo ""
        echo "Stopping Vite dev server..."
        kill_tree "$VITE_PID" TERM
        sleep 1
        kill_tree "$VITE_PID" KILL
    fi
}

#######################################
main() {
    print_header
    check_node
    ensure_data_dir
    ensure_gitignore
    check_node_modules

    if port_is_open; then
        echo "Vite dev server is already running on port $VITE_PORT"
        echo ""
        echo -e "${GREEN}ExamForge is already available at: ${VITE_URL}${NC}"
        echo "Reuse the ExamForge tab that is already open (not opening a duplicate tab)."
        echo "If no tab is open, visit: $VITE_URL"
        exit 0
    fi

    echo "Starting Vite dev server on $VITE_URL ..."
    echo ""

    cd "$PROJECT_ROOT"
    npm run dev -- --host "$VITE_BIND_HOST" --port "$VITE_PORT" --bypass-lock > "$LOG_FILE" 2>&1 &
    VITE_PID=$!

    trap cleanup INT TERM

    # Wait until the server is actually listening (up to 60 seconds)
    local ready=0
    for _ in $(seq 1 120); do
        if ! kill -0 "$VITE_PID" 2>/dev/null; then
            break
        fi
        if port_is_open; then
            ready=1
            break
        fi
        sleep 0.5
    done

    if [ "$ready" -ne 1 ]; then
        echo -e "${RED}ERROR: Vite failed to start.${NC}"
        echo ""
        echo "--- Vite log ---"
        tail -n 40 "$LOG_FILE" 2>/dev/null
        echo "----------------"
        cleanup
        exit 1
    fi

    echo -e "${GREEN}============================================================================${NC}"
    echo -e "${GREEN}ExamForge is now running!${NC}"
    echo -e "${GREEN}============================================================================${NC}"
    echo ""
    echo "Local URL: $VITE_URL"
    echo ""
    setup_lan
    windows_lan_ip="$(cmd.exe /c ipconfig 2>/dev/null | grep -i 'IPv4' | grep -v '127.0.0.1' | head -1 | sed -E 's/.*: *//' | tr -d '[:space:]')"
    if [ -n "$windows_lan_ip" ]; then
        echo "LAN URL:   http://$windows_lan_ip:$VITE_PORT"
        echo "           (other devices on the same network; admin rights may be needed for the port proxy)"
    fi
    echo ""
    echo "Notes:"
    echo "- SQLite data persists in browser IndexedDB (per origin)"
    echo "- Use a different port: VITE_PORT=5174 ./launch-examforge-web.sh"
    echo "- For LAN access, run: npm run dev:lan"
    echo ""
    echo "Press Ctrl+C to stop the server and exit this script."
    echo ""

    echo "Opening browser at $VITE_URL ..."
    open_browser "$VITE_URL"

    wait "$VITE_PID"
}

main "$@"
