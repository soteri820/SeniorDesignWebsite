"""Local file sorter for C:\\SeniorDesignSite\\context.

Run:  python tools/sorter/server.py   (then open http://127.0.0.1:5180)

Keeps decisions + tags in context/sorter_state.json. "Apply deletions" sends
files marked delete to the Windows Recycle Bin (nothing is hard-deleted).
"""
import argparse
import ctypes
import hashlib
import json
import mimetypes
import os
import sys
import threading
from datetime import date
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from PIL import Image, ImageOps

HERE = Path(__file__).resolve().parent
ROOT = (HERE.parent.parent / "context").resolve()
STATE = ROOT / "sorter_state.json"
ITERATIONS = ROOT / "solidworks_iterations.json"
CACHE = HERE / ".thumbs"
THUMB_PX = 480

KINDS = {
    "image": {".jpg", ".jpeg", ".png", ".webp", ".gif"},
    "video": {".mp4", ".mov", ".webm", ".m4v"},
    "document": {".pdf", ".docx", ".doc", ".pptx", ".xlsx", ".txt", ".md"},
    "cad": {".sldprt", ".sldasm", ".slddrw", ".x_t", ".step", ".stp", ".dxf", ".cwr", ".stl"},
}
SKIP_NAMES = {STATE.name, ITERATIONS.name, "solidworks_iterations.md"}

DEFAULT_TAGS = [
    "Hero", "Design Process", "CAD", "CFD", "FEA",
    "Manufacturing", "Assembly", "Testing", "Team", "Gallery",
]

lock = threading.Lock()


def kind_of(p: Path) -> str:
    ext = p.suffix.lower()
    for k, exts in KINDS.items():
        if ext in exts:
            return k
    return "other"


def safe_path(rel: str) -> Path:
    p = (ROOT / rel).resolve()
    if ROOT not in p.parents and p != ROOT:
        raise PermissionError(rel)
    return p


def load_state() -> dict:
    if STATE.exists():
        s = json.loads(STATE.read_text(encoding="utf-8"))
    else:
        s = {}
    s.setdefault("tags", list(DEFAULT_TAGS))
    s.setdefault("files", {})
    s.setdefault("deleted", [])
    return s


def save_state(s: dict) -> None:
    tmp = STATE.with_suffix(".tmp")
    tmp.write_text(json.dumps(s, indent=2, ensure_ascii=False), encoding="utf-8")
    os.replace(tmp, STATE)


def load_iterations() -> dict:
    """Map rel path -> {iteration, order, name, role, note, confidence}."""
    if not ITERATIONS.exists():
        return {}
    try:
        data = json.loads(ITERATIONS.read_text(encoding="utf-8"))
    except Exception:
        return {}
    out = {}
    for it in data.get("iterations", []):
        for f in it.get("files", []):
            out[f["path"].replace("\\", "/")] = {
                "id": it.get("id"), "order": it.get("order"), "name": it.get("name"),
                "role": f.get("role"), "note": f.get("note"), "confidence": f.get("confidence"),
            }
    for f in data.get("unplaced", []):
        out[f["path"].replace("\\", "/")] = {"id": None, "order": 999, "name": "Unplaced",
                                             "note": f.get("reason")}
    return out


def list_files() -> list:
    iters = load_iterations()
    files = []
    for p in sorted(ROOT.rglob("*")):
        if not p.is_file() or p.name in SKIP_NAMES or p.name.startswith("~$"):
            continue
        rel = p.relative_to(ROOT).as_posix()
        st = p.stat()
        files.append({
            "path": rel,
            "name": p.name,
            "folder": p.parent.relative_to(ROOT).as_posix() if p.parent != ROOT else "",
            "kind": kind_of(p),
            "size": st.st_size,
            "mtime": int(st.st_mtime),
            "iteration": iters.get(rel),
        })
    return files


def thumb(rel: str) -> Path:
    src = safe_path(rel)
    st = src.stat()
    key = hashlib.sha1(f"{rel}|{st.st_size}|{st.st_mtime_ns}".encode()).hexdigest()
    out = CACHE / f"{key}.jpg"
    if out.exists():
        return out
    CACHE.mkdir(exist_ok=True)
    with Image.open(src) as im:
        if im.format == "JPEG":
            im.draft("RGB", (THUMB_PX * 2, THUMB_PX * 2))
        im = ImageOps.exif_transpose(im)
        im.thumbnail((THUMB_PX, THUMB_PX))
        if im.mode in ("RGBA", "LA", "P"):
            im = im.convert("RGBA")
            bg = Image.new("RGB", im.size, (255, 255, 255))
            bg.paste(im, mask=im.split()[-1])
            im = bg
        im.convert("RGB").save(out, "JPEG", quality=80)
    return out


# --- Recycle Bin (Windows) ----------------------------------------------------
class _SHFILEOPSTRUCTW(ctypes.Structure):
    _fields_ = [
        ("hwnd", ctypes.c_void_p), ("wFunc", ctypes.c_uint),
        ("pFrom", ctypes.c_wchar_p), ("pTo", ctypes.c_wchar_p),
        ("fFlags", ctypes.c_ushort), ("fAnyOperationsAborted", ctypes.c_int),
        ("hNameMappings", ctypes.c_void_p), ("lpszProgressTitle", ctypes.c_wchar_p),
    ]


def recycle(path: Path) -> None:
    if sys.platform != "win32":
        raise RuntimeError("Recycle Bin is only supported on Windows")
    op = _SHFILEOPSTRUCTW()
    op.wFunc = 3  # FO_DELETE
    op.pFrom = str(path) + "\0"  # ctypes adds the second terminator
    op.fFlags = 0x40 | 0x10 | 0x4 | 0x400  # ALLOWUNDO|NOCONFIRMATION|SILENT|NOERRORUI
    rc = ctypes.windll.shell32.SHFileOperationW(ctypes.byref(op))
    if rc != 0 or op.fAnyOperationsAborted or path.exists():
        raise OSError(f"SHFileOperation failed ({rc})")


# --- HTTP -----------------------------------------------------------------------
class Handler(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):  # quieter console
        if "/api/thumb" not in (args[0] if args else ""):
            sys.stderr.write("%s\n" % (fmt % args))

    def _json(self, obj, code=200):
        body = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _file(self, path: Path, ctype=None, cache=False):
        size = path.stat().st_size
        ctype = ctype or mimetypes.guess_type(path.name)[0] or "application/octet-stream"
        if path.suffix.lower() == ".mov":
            ctype = "video/mp4"  # lets Chromium try H.264 .mov files
        start, end = 0, size - 1
        rng = self.headers.get("Range")
        if rng and rng.startswith("bytes="):
            a, _, b = rng[6:].split(",")[0].partition("-")
            if a:
                start = int(a)
                end = int(b) if b else size - 1
            else:
                start = max(0, size - int(b))
            end = min(end, size - 1)
            self.send_response(206)
            self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
        else:
            self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Content-Length", str(end - start + 1))
        self.send_header("Cache-Control", "max-age=86400" if cache else "no-cache")
        self.end_headers()
        with open(path, "rb") as f:
            f.seek(start)
            left = end - start + 1
            try:
                while left > 0:
                    chunk = f.read(min(1 << 20, left))
                    if not chunk:
                        break
                    self.wfile.write(chunk)
                    left -= len(chunk)
            except (ConnectionResetError, BrokenPipeError, ConnectionAbortedError):
                pass

    def do_GET(self):
        u = urlparse(self.path)
        q = parse_qs(u.query)
        try:
            if u.path in ("/", "/index.html"):
                return self._file(HERE / "index.html", "text/html; charset=utf-8")
            if u.path == "/api/files":
                with lock:
                    return self._json({"root": str(ROOT), "files": list_files(), "state": load_state()})
            if u.path == "/api/thumb":
                return self._file(thumb(q["p"][0]), "image/jpeg", cache=True)
            if u.path == "/media":
                return self._file(safe_path(q["p"][0]))
            self.send_error(404)
        except PermissionError:
            self.send_error(403)
        except FileNotFoundError:
            self.send_error(404)
        except (ConnectionResetError, BrokenPipeError, ConnectionAbortedError):
            pass
        except Exception as e:
            self._json({"error": str(e)}, 500)

    def do_POST(self):
        u = urlparse(self.path)
        n = int(self.headers.get("Content-Length") or 0)
        body = json.loads(self.rfile.read(n) or b"{}")
        try:
            if u.path == "/api/state":
                # body: {"files": {path: entry|null}, "tags": [...]?}  (partial update)
                with lock:
                    s = load_state()
                    for path, entry in (body.get("files") or {}).items():
                        safe_path(path)
                        if entry is None or (not entry.get("decision") and not entry.get("tags")
                                             and not entry.get("note")):
                            s["files"].pop(path, None)
                        else:
                            s["files"][path] = {k: entry[k] for k in ("decision", "tags", "note") if k in entry}
                    if isinstance(body.get("tags"), list):
                        s["tags"] = [str(t) for t in body["tags"]]
                    save_state(s)
                return self._json({"ok": True})
            if u.path == "/api/apply":
                done, failed = [], []
                with lock:
                    s = load_state()
                    targets = [p for p, e in s["files"].items() if e.get("decision") == "delete"]
                    for rel in targets:
                        try:
                            p = safe_path(rel)
                            if p.exists():
                                recycle(p)
                            done.append(rel)
                            s["files"].pop(rel, None)
                            s["deleted"].append({"path": rel, "on": date.today().isoformat()})
                        except Exception as e:
                            failed.append({"path": rel, "error": str(e)})
                    save_state(s)
                return self._json({"recycled": done, "failed": failed})
            self.send_error(404)
        except PermissionError:
            self.send_error(403)
        except Exception as e:
            self._json({"error": str(e)}, 500)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=5180)
    a = ap.parse_args()
    srv = ThreadingHTTPServer(("127.0.0.1", a.port), Handler)
    print(f"Sorter on http://127.0.0.1:{a.port}  (root: {ROOT})", flush=True)
    srv.serve_forever()


if __name__ == "__main__":
    main()
