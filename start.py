#!/usr/bin/env python3
"""Cross-platform launcher for IntelliRoute EMS (Windows, Linux, macOS)."""

from __future__ import annotations

import argparse
import functools
import http.server
import pathlib
import socket
import subprocess
import sys
import threading
import webbrowser

ROOT_DIR = pathlib.Path(__file__).resolve().parent


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    """Serve static files from repo root with clean console output."""

    def log_message(self, format: str, *args: object) -> None:
        if args and str(args[1]).startswith(("4", "5")):
            super().log_message(format, *args)


def find_open_port(host: str, preferred_port: int, attempts: int = 20) -> int:
    """Return preferred_port if free, otherwise scan nearby ports or pick an OS port."""
    for port in range(preferred_port, preferred_port + attempts):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
            sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            try:
                sock.bind((host, port))
                return port
            except OSError:
                continue
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind((host, 0))
        return int(sock.getsockname()[1])


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Start IntelliRoute EMS local server and open the tactical UI."
    )
    parser.add_argument("--host", default="127.0.0.1", help="Bind host (default: 127.0.0.1)")
    parser.add_argument("--port", type=int, default=8080, help="Preferred port (default: 8080)")
    parser.add_argument("--no-browser", action="store_true", help="Do not open a browser tab")
    parser.add_argument(
        "--verify",
        action="store_true",
        help="Run scripts/verify_goldfish_gate.py before starting the server",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Resolve URL and exit immediately without blocking (for CI/smoke tests)",
    )
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)

    if not (ROOT_DIR / "ui" / "index.html").is_file():
        print(f"[error] Missing ui/index.html under {ROOT_DIR}", file=sys.stderr)
        return 1

    if args.verify:
        gate_script = ROOT_DIR / "scripts" / "verify_goldfish_gate.py"
        res = subprocess.run([sys.executable, str(gate_script)], check=False, cwd=ROOT_DIR)
        if res.returncode != 0:
            return res.returncode

    port = find_open_port(args.host, args.port)
    entry_path = (
        "/docs/intelliroute_deep_dive_diagram.html"
        if (ROOT_DIR / "docs" / "intelliroute_deep_dive_diagram.html").is_file()
        else "/ui/"
    )
    url = f"http://{args.host}:{port}{entry_path}"
    ui_url = f"http://{args.host}:{port}/ui/"

    print("========================================")
    print("  IntelliRoute EMS — Tactical Dispatch  ")
    print("========================================")
    print(f"  Root   : {ROOT_DIR}")
    print(f"  URL    : {url}")
    print(f"  UI URL : {ui_url}")
    print("  Stop   : Press Ctrl+C")
    print("========================================")

    if args.dry_run:
        return 0

    handler = functools.partial(QuietHandler, directory=str(ROOT_DIR))
    server = http.server.ThreadingHTTPServer((args.host, port), handler)
    server.daemon_threads = True

    if not args.no_browser:
        threading.Timer(0.5, lambda: webbrowser.open(url)).start()

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down IntelliRoute EMS server...")
    finally:
        server.server_close()

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
