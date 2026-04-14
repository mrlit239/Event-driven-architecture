from __future__ import annotations

import argparse
import os
import webbrowser
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
DEFAULT_PORT = 8765


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Serve the Event-Driven Architecture visual demo.")
    parser.add_argument("--port", type=int, default=DEFAULT_PORT, help="Port to serve on. Default: 8765")
    parser.add_argument(
        "--no-open",
        action="store_true",
        help="Do not automatically open the browser.",
    )
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    os.chdir(ROOT)

    url = f"http://127.0.0.1:{args.port}/demo/eda_demo_ui.html"
    server = ThreadingHTTPServer(("127.0.0.1", args.port), SimpleHTTPRequestHandler)

    print(f"Serving visual demo at: {url}")
    print("Press Ctrl+C to stop the server.")

    if not args.no_open:
        webbrowser.open(url)

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nServer stopped.")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
