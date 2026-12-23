"""Write the committed OpenAPI contract to backend/openapi.json."""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from app.main import app  # noqa: E402


def main() -> int:
    target = ROOT / "openapi.json"
    schema = app.openapi()
    target.write_text(json.dumps(schema, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    print(f"Wrote {target} with {len(schema['paths'])} paths")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
