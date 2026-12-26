"""Exercise the packaged CLI against a synthetic OpenClaw transcript."""
import hashlib
import json
import os
from pathlib import Path
import resource
import sqlite3
import subprocess
import sys
import time

scratch = Path(sys.argv[1])
home = scratch / "home"
# Engram discovers workspace configuration inside the user's home.
repo = home / "fixture"
repo.mkdir(parents=True)
command = [str(scratch / "consumer/node_modules/.bin/engram")]
environment = dict(os.environ, HOME=str(home))


def run(*args):
    output = subprocess.check_output(command + list(args), env=environment, cwd=repo)
    return json.loads(output)


def size(path):
    return path.stat().st_size if path.exists() else 0


run("init")
source = repo / "session.jsonl"
header = {"type": "session", "id": "fixture", "timestamp": "2026-01-01T00:00:00Z"}


def message(key, text):
    return {"type": "message", "id": key, "timestamp": "2026-01-01T00:01:00Z",
            "message": {"role": "user", "content": text}}


source.write_text(json.dumps(header) + "\n" + json.dumps(message("first", "cedarneedle")) + "\n")
started = time.monotonic()
assert run("ingest", str(source))["imported_tapes"] == 1
ingest_seconds = time.monotonic() - started
store = repo / ".engram"
index = store / "index.sqlite"
tape, = (store / "tapes").rglob("*.jsonl.zst")
compressed = tape.read_bytes()
content = subprocess.check_output(["zstd", "-dc", str(tape)])
assert tape.name == hashlib.sha256(content).hexdigest() + ".jsonl.zst"
assert b"cedarneedle" in content

with source.open("a") as stream:
    stream.write(json.dumps(message("second", "willowneedle")) + "\n")

# Hold the WAL writer slot so the new ingest cannot commit before our query.
with sqlite3.connect(index) as lock:
    lock.execute("BEGIN IMMEDIATE")
    with subprocess.Popen(command + ["ingest", str(source)], env=environment,
                          cwd=repo, stdout=subprocess.PIPE) as writer:
        try:
            started = time.monotonic()
            assert run("grep", "cedarneedle", "--count")["total"] == 1
            query_seconds = time.monotonic() - started
            assert writer.poll() is None, "ingest ended before the concurrent read"
        finally:
            lock.rollback()
        output, _ = writer.communicate(timeout=60)
        assert writer.returncode == 0, output
        assert json.loads(output)["imported_tapes"] == 1, output
    wal_bytes = size(Path(str(index) + "-wal"))
assert run("grep", "willowneedle", "--count")["total"] == 1
assert tape.read_bytes() == compressed
print(json.dumps({"tape": tape.name, "compressed_bytes": len(compressed),
                  "decoded_bytes": len(content), "index_bytes": size(index),
                  "wal_bytes_after_ingest": wal_bytes, "initial_ingest_seconds": ingest_seconds,
                  "concurrent_query_seconds": query_seconds,
                  "max_child_rss_kib": resource.getrusage(resource.RUSAGE_CHILDREN).ru_maxrss}))
