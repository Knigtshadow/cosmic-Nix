#!/data/data/com.termux/files/usr/bin/bash
# Cosmic Nix Android - Launcher
# Starts the Flask backend server internally.
#
# Usage:
#   bash run.sh
#
# The Flask server will start on http://127.0.0.1:8080 (or port specified in
# the NIX_PORT environment variable). The app UI is served from ./static/vite/.

set -e

APP_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$APP_DIR"

echo "=== Cosmic Nix Android Launcher ==="
echo "App directory: $APP_DIR"
echo "Port: ${NIX_PORT:-8080}"
echo ""

# Make sure we are in the app directory
cd "$APP_DIR" || exit 1

# Kill any existing server
if [ -f "nix.pid" ]; then
    OLD=$(cat nix.pid 2>/dev/null)
    if [ -n "$OLD" ] && kill -0 "$OLD" 2>/dev/null; then
        echo "Stopping existing server (pid $OLD)..."
        kill "$OLD" 2>/dev/null || true
        sleep 1
    fi
fi

# Remove stale pid file
rm -f nix.pid

echo "Starting Flask server on port ${NIX_PORT:-8080}..."
echo ""

python3 server.py > server.log 2>&1 &
SERVER_PID=$!
echo $SERVER_PID > nix.pid

# Wait for the server to start
echo "Waiting for server to start..."
for i in $(seq 1 20); do
    if curl -sf http://127.0.0.1:${NIX_PORT:-8080}/api/health > /dev/null 2>&1; then
        echo "Server is up (pid $SERVER_PID)!"
        echo "API: http://127.0.0.1:${NIX_PORT:-8080}"
        echo "UI:  http://127.0.0.1:${NIX_PORT:-8080} (open this in your browser)"
        exit 0
    fi
    sleep 1
done

echo "Server did not respond within 20 seconds."
echo "=== server.log ==="
cat server.log
exit 1
