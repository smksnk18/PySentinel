"""PySentinel local dashboard server. Standard library only.

Run: python app.py [folder]
Then open http://127.0.0.1:8765 in your browser.
"""
import json
import os
import platform
import sys
import threading
import time
from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from monitor import disk_usage, human_size, largest_files, folder_size, write_log

PORT = 8765
HERE = Path(__file__).resolve().parent
UI = HERE / "ui"
HOME = str(Path.home())
ROOT = os.path.abspath(os.path.expanduser(sys.argv[1])) if len(sys.argv) > 1 else HOME
HISTORY = HERE / "history.json"
LOCK = threading.Lock()


def category(path):
    p = path.lower().replace("\\", "/")
    if any(k in p for k in ("docker", "virtualbox", ".vmdk", ".vhd", ".qcow2", ".vdi")):
        return "Docker & virtual machines"
    if any(k in p for k in (".gguf", ".safetensors", ".ckpt", ".onnx", ".pt", ".ollama", "huggingface")):
        return "ML models"
    if any(k in p for k in ("/cache", "/.cache", "/temp/", "/tmp/", ".log")):
        return "Caches & logs"
    if any(k in p for k in ("node_modules", "/.git/", "venv", "/workspace/", "/projects/")):
        return "Developer files"
    if p.endswith((".mp4", ".mov", ".mkv", ".jpg", ".jpeg", ".png", ".heic", ".mp3", ".wav")):
        return "Photos, video & audio"
    return "Other files"


def scan(path):
    start = time.time()
    size = folder_size(path)
    files = largest_files(path, 5)
    count = 0
    categories = {}
    skipped = 0

    for root, dirs, names in os.walk(path, onerror=lambda _e: None):
        dirs[:] = [d for d in dirs if not os.path.islink(os.path.join(root, d))]
        for name in names:
            fp = os.path.join(root, name)
            try:
                if os.path.islink(fp):
                    continue
                file_size = os.path.getsize(fp)
                count += 1
                group = category(fp)
                categories[group] = categories.get(group, 0) + file_size
            except OSError:
                skipped += 1

    return {
        "path": path,
        "bytes": size,
        "files": count,
        "skipped": skipped,
        "seconds": round(time.time() - start, 2),
        "categories": sorted(categories.items(), key=lambda item: -item[1]),
        "top": [{"path": fp, "bytes": file_size} for file_size, fp in files],
    }


def overview():
    total, used, free = disk_usage(ROOT)
    total_b, used_b, free_b = (int(v * (1024 ** 3)) for v in (total, used, free))
    percent = round(used_b / total_b * 100, 1) if total_b else 0
    drive = os.path.splitdrive(ROOT)[0] or ROOT
    presets = [p for p in (ROOT, HOME, os.path.join(HOME, "Downloads"),
                            os.path.join(HOME, "Documents")) if os.path.isdir(p)]
    return {
        "total": total_b, "used": used_b, "free": free_b, "percent": percent,
        "device": drive, "fstype": platform.system(),
        "python": platform.python_version(),
        "os": f"{platform.system()} {platform.release()}",
        "user": os.environ.get("USERNAME") or os.environ.get("USER") or "Local user",
        "host": platform.node(), "root": ROOT, "presets": list(dict.fromkeys(presets))
    }


def read_history():
    try:
        return json.loads(HISTORY.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []


def record(result):
    info = overview()
    now = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    free_percent = 100 - info["percent"]
    write_log(now, free_percent, result["bytes"])
    with LOCK:
        history = read_history()
        history.append({"time": now, "percent": info["percent"], "used": info["used"]})
        HISTORY.write_text(json.dumps(history[-2000:]), encoding="utf-8")


class Handler(BaseHTTPRequestHandler):
    def send_data(self, body, kind="application/json", code=200):
        if not isinstance(body, (str, bytes)):
            body = json.dumps(body)
        if isinstance(body, str):
            body = body.encode("utf-8", "replace")
        self.send_response(code)
        self.send_header("Content-Type", kind + "; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.headers.get("Host") not in (f"127.0.0.1:{PORT}", f"localhost:{PORT}"):
            return self.send_data({"error": "Forbidden"}, code=403)

        request = urlparse(self.path)
        path = os.path.abspath(os.path.expanduser(
            parse_qs(request.query).get("path", [ROOT])[0]
        ))

        try:
            if request.path == "/":
                html = (UI / "dashboard.html").read_text(encoding="utf-8")
                html = html.replace("</body>", '<script src="/live.js"></script></body>')
                self.send_data(html, "text/html")
            elif request.path == "/live.js":
                self.send_data((UI / "live.js").read_bytes(), "text/javascript")
            elif request.path == "/api/overview":
                self.send_data(overview())
            elif request.path == "/api/history":
                self.send_data(read_history())
            elif request.path == "/api/logs":
                log_file = HERE / "health_log.txt"
                lines = log_file.read_text(encoding="utf-8").splitlines() if log_file.exists() else []
                self.send_data(lines[-50:][::-1])
            elif request.path == "/api/dirs":
                with os.scandir(path) as entries:
                    dirs = sorted(e.path for e in entries if e.is_dir(follow_symlinks=False))
                self.send_data(dirs[:100])
            elif request.path == "/api/scan":
                if not os.path.isdir(path):
                    return self.send_data({"error": "Folder does not exist or is not accessible."}, code=400)
                result = scan(path)
                record(result)
                self.send_data(result)
            else:
                self.send_data({"error": "Not found"}, code=404)
        except OSError as error:
            self.send_data({"error": f"Could not read {error.filename or path}: {error.strerror}"}, code=400)

    def log_message(self, _format, *_args):
        # Keep terminal output quiet; server errors are still returned to the UI.
        pass


if __name__ == "__main__":
    print("PySentinel dashboard server")
    print(f"Scanning root: {ROOT}")
    print(f"Open: http://127.0.0.1:{PORT}")
    print("Press Ctrl+C to stop.")
    ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()
