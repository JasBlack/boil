#!/usr/bin/env python3
"""Tiny static server for the tool. Run:  python3 serve.py [port] [--isolate]   then open http://localhost:8765/
Only extra over python's built-in server: the right content types for .wasm, .mjs, .onnx, .whl and .task files,
and no caching, so edits show up on reload. It listens on this computer only."""
import http.server, os, socketserver, sys

ARGS = [a for a in sys.argv[1:] if not a.startswith('--')]
PORT = int(ARGS[0]) if ARGS else 8765
ISOLATE = '--isolate' in sys.argv  # lets the browser use CPU threads for matting when it has no WebGPU
ROOT = os.path.dirname(os.path.abspath(__file__))

class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.html': 'text/html',
        '.wasm': 'application/wasm', '.json': 'application/json',
        '.onnx': 'application/octet-stream', '.task': 'application/octet-stream',
        '.whl': 'application/octet-stream', '.zip': 'application/zip', '.py': 'text/plain',
    }
    def __init__(self, *a, **k): super().__init__(*a, directory=ROOT, **k)
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Content-Security-Policy', "connect-src 'self' blob: data: https://jas.black https://app.kit.com")  # only the updates sign-up in the eye menu may call out
        if ISOLATE:
            self.send_header('Cross-Origin-Opener-Policy', 'same-origin')
            self.send_header('Cross-Origin-Embedder-Policy', 'credentialless')
        super().end_headers()
    def log_message(self, fmt, *args):
        if args and str(args[1] if len(args) > 1 else '').startswith(('4', '5')): super().log_message(fmt, *args)

class Server(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    allow_reuse_address = True

if __name__ == '__main__':
    with Server(('127.0.0.1', PORT), Handler) as httpd:
        print(f'BOIL is running at http://localhost:{PORT}/  (Ctrl+C to stop)')
        try: httpd.serve_forever()
        except KeyboardInterrupt: pass
