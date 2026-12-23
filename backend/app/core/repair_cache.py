"""Short-lived in-process store for repaired CSVs (M4, F6).

The database never sees a repaired row (F6-AC6): the three files live here for
30 minutes after the repair runs, behind an unguessable download token.

The byte cap keeps three 100k-row files plus a couple of concurrent users from
pinning the whole container's memory.
"""
import threading
import time
from collections import OrderedDict

CAP_ENTRIES = 8
TTL_SECONDS = 30 * 60
MAX_TOTAL_BYTES = 96 * 1024 * 1024

_lock = threading.Lock()
_store: "OrderedDict[str, tuple[float, dict]]" = OrderedDict()


def _total_bytes() -> int:
    return sum(entry["size"] for _stored_at, entry in _store.values())


def put(analysis_id: str, body: dict, files: dict[str, tuple[str, bytes]]) -> None:
    size = sum(len(data) for _name, data in files.values())
    if size > MAX_TOTAL_BYTES:
        return  # too large to keep; the comparison still works, downloads expire
    with _lock:
        _store[analysis_id] = (time.time(), {"body": body, "files": files, "size": size})
        _store.move_to_end(analysis_id)
        while len(_store) > CAP_ENTRIES or _total_bytes() > MAX_TOTAL_BYTES:
            _store.popitem(last=False)


def get(analysis_id: str) -> dict | None:
    with _lock:
        entry = _store.get(analysis_id)
        if entry is None:
            return None
        stored_at, value = entry
        if time.time() - stored_at > TTL_SECONDS:
            del _store[analysis_id]
            return None
        _store.move_to_end(analysis_id)
        return value
