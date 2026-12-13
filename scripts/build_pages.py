"""Build the static GitHub Pages site: the frontend plus the lab in Pyodide.

::

    python scripts/build_pages.py              # -> _site/
    python -m http.server -d _site 8001        # try it at http://localhost:8001

The browser runs the same Flask app as ``serve``, inside Pyodide (CPython
compiled to WebAssembly), in a Web Worker (``web/js/pyodide/worker.js``).
Games that need OpenSpiel (a C++ extension without a Pyodide build) fail to
import there, so the registry lists them as broken and the catalog hides them.

Output::

    _site/                  copy of web/, marked <meta name="sl-backend" content="pyodide">
    _site/vendor/pyodide/   Pyodide runtime plus the packages with C code (numpy, ...)
    _site/py/bundle.zip     strategy_lab, catanatron, gymnasium and pure-Python deps
    _site/py/manifest.json  what the worker loads
    _site/sw.js             service worker, filled with a version and every file
    _site/version.json      {version, commit}: the build stamp feedback issues quote

Downloads are cached in ``.cache/pages``. The zip is byte-identical between
builds of the same sources, so an unchanged deploy keeps the same version
and phones do not download the app again.
"""

from __future__ import annotations

import argparse
import hashlib
import importlib.util
import json
import shutil
import subprocess
import sys
import tempfile
import tomllib
import urllib.request
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "web"
CACHE = ROOT / ".cache" / "pages"

PYODIDE_VERSION = "314.0.8"
PYODIDE_CDN = f"https://cdn.jsdelivr.net/pyodide/v{PYODIDE_VERSION}/full/"
PYODIDE_CORE = ["pyodide.mjs", "pyodide.asm.mjs", "pyodide.asm.wasm",
                "python_stdlib.zip", "pyodide-lock.json"]
#: Packages with C code, prebuilt by Pyodide (names as in pyodide-lock.json).
PYODIDE_PACKAGES = ["numpy", "markupsafe"]
#: Pure-Python dependencies, from PyPI at the versions pinned in uv.lock.
PURE_DEPS = ["flask", "werkzeug", "jinja2", "itsdangerous", "blinker", "click",
             "networkx", "cloudpickle", "typing-extensions", "farama-notifications"]
#: Packages copied from source: (directory that contains it, package name).
SOURCES = [(ROOT, "strategy_lab"),
           (ROOT / "catanatron" / "catanatron", "catanatron"),
           (ROOT / "Gymnasium", "gymnasium")]
SKIP = {"__pycache__", ".DS_Store"}


def fetch(name: str) -> Path:
    """One file of the Pyodide distribution, downloaded once into the cache."""
    path = CACHE / f"pyodide-{PYODIDE_VERSION}" / name
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        print(f"  download {name}")
        with urllib.request.urlopen(PYODIDE_CDN + name) as r:
            part = path.with_name(path.name + ".part")
            part.write_bytes(r.read())
        part.rename(path)
    return path


def pyodide_runtime(dest: Path) -> None:
    """Core files plus PYODIDE_PACKAGES and their dependencies."""
    dest.mkdir(parents=True)
    for name in PYODIDE_CORE:
        shutil.copy(fetch(name), dest / name)
    lock = json.loads((dest / "pyodide-lock.json").read_text())["packages"]
    todo, seen = list(PYODIDE_PACKAGES), set()
    while todo:
        name = todo.pop()
        if name not in seen:
            seen.add(name)
            todo.extend(lock[name]["depends"])
    for name in sorted(seen):
        file = lock[name]["file_name"]
        shutil.copy(fetch(file), dest / file)


def locked_versions() -> dict[str, str]:
    lock = tomllib.loads((ROOT / "uv.lock").read_text())
    versions: dict[str, str] = {}
    for pkg in lock["package"]:
        if "version" in pkg:  # editable path packages have none
            versions.setdefault(pkg["name"], pkg["version"])
    return versions


def install_pure(target: Path) -> None:
    """pip-install PURE_DEPS (wheels only, no dependency resolution) into target."""
    versions = locked_versions()
    reqs = [f"{name}=={versions[name]}" for name in PURE_DEPS]
    flags = ["--no-deps", "--only-binary", ":all:", "--target", str(target)]
    if importlib.util.find_spec("pip"):
        cmd = [sys.executable, "-m", "pip", "install", "--quiet", "--no-compile", *flags]
    else:  # a uv venv has no pip
        cmd = ["uv", "pip", "install", "--quiet", "--python", sys.executable, *flags]
    subprocess.run([*cmd, *reqs], check=True)


def bundle(dest: Path) -> None:
    """Zip the sources and pure deps, in a fixed order with fixed timestamps."""
    files: dict[str, Path] = {}
    with tempfile.TemporaryDirectory() as tmp:
        site = Path(tmp)
        install_pure(site)
        roots = [(site, p.name) for p in site.iterdir() if p.name != "bin"] + SOURCES
        for base, name in roots:
            top = base / name
            paths = [top] if top.is_file() else top.rglob("*")
            for p in paths:
                if p.is_file() and not SKIP & set(p.parts) and p.suffix != ".pyc":
                    files[p.relative_to(base).as_posix()] = p
        with zipfile.ZipFile(dest, "w", zipfile.ZIP_DEFLATED) as z:
            for arc in sorted(files):
                info = zipfile.ZipInfo(arc, date_time=(1980, 1, 1, 0, 0, 0))
                info.compress_type = zipfile.ZIP_DEFLATED
                z.writestr(info, files[arc].read_bytes())


def replace_once(text: str, old: str, new: str, where: str) -> str:
    if text.count(old) != 1:
        raise SystemExit(f"{where}: expected {old!r} exactly once")
    return text.replace(old, new)


def git_commit() -> str:
    """Short hash of the checked-out commit, or "" outside a git checkout."""
    try:
        out = subprocess.run(["git", "rev-parse", "--short=12", "HEAD"], cwd=ROOT,
                             capture_output=True, text=True, check=True)
    except (OSError, subprocess.CalledProcessError):
        return ""
    return out.stdout.strip()


def service_worker(site: Path) -> str:
    """Fill sw.js with the precache list and a version hashed from all files."""
    files = sorted(p.relative_to(site).as_posix() for p in site.rglob("*")
                   if p.is_file() and p.name != "sw.js")
    digest = hashlib.sha256()
    for name in files:
        digest.update(name.encode())
        digest.update((site / name).read_bytes())
    version = digest.hexdigest()[:12]
    # The build stamp names the commit for feedback issues. It stays out of the
    # hash: a commit that changes no site file keeps the version.
    stamp = {"version": version, "commit": git_commit()}
    (site / "version.json").write_text(json.dumps(stamp))
    sw = site / "sw.js"
    text = replace_once(sw.read_text(), "const VERSION = 'dev';",
                        f"const VERSION = '{version}';", "sw.js")
    text = replace_once(text, "[/*__PRECACHE__*/]",
                        json.dumps(["./", *files, "version.json"]), "sw.js")
    sw.write_text(text)
    return version


def build(out: Path) -> None:
    if out.exists():
        shutil.rmtree(out)
    shutil.copytree(WEB, out, ignore=shutil.ignore_patterns(*SKIP))
    index = out / "index.html"
    index.write_text(replace_once(
        index.read_text(), '<meta charset="utf-8">',
        '<meta charset="utf-8">\n  <meta name="sl-backend" content="pyodide">', "index.html"))
    print("Pyodide runtime")
    pyodide_runtime(out / "vendor" / "pyodide")
    print("Python bundle")
    (out / "py").mkdir()
    bundle(out / "py" / "bundle.zip")
    (out / "py" / "manifest.json").write_text(json.dumps(
        {"packages": PYODIDE_PACKAGES, "bundle": "py/bundle.zip"}, indent=2))
    version = service_worker(out)
    size = sum(p.stat().st_size for p in out.rglob("*") if p.is_file())
    print(f"Built {out} (version {version}, {size / 1e6:.1f} MB)")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--out", type=Path, default=ROOT / "_site")
    build(parser.parse_args().out.resolve())


if __name__ == "__main__":
    main()
