#!/bin/bash
# Double-click on macOS: starts the local server and opens the tool in the default browser.
cd "$(dirname "$0")" || exit 1
PORT=8765
( sleep 1; open "http://localhost:$PORT/" ) &
exec python3 serve.py "$PORT" --isolate
