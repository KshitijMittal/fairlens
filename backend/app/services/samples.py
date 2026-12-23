"""Bundled sample lookup, shared by the sample run and repairs."""
from pathlib import Path


def _samples_dir() -> Path:
    here = Path(__file__).resolve()
    for parent in here.parents:
        candidate = parent / "samples"
        if (candidate / "scholarship.csv").exists():
            return candidate
    return here.parents[2] / "samples"


SAMPLES_DIR = _samples_dir()
SAMPLE_FILES = {
    "scholarship": "scholarship.csv",
    "loan_approvals": "loan_approvals.csv",
    "hiring_shortlist": "hiring_shortlist.csv",
}


def read_sample(slug: str) -> bytes | None:
    filename = SAMPLE_FILES.get(slug)
    if filename is None:
        return None
    path = SAMPLES_DIR / filename
    return path.read_bytes() if path.exists() else None
