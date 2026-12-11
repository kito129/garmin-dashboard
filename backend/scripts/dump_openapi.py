"""Write the api's OpenAPI spec to openapi/rrc-api.json, the file the TypeScript types are generated from.

Run from backend/: uv run python scripts/dump_openapi.py
"""

import copy
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.main import app  # noqa: E402

# A fixed version, so the release number never makes the committed spec drift.
spec = copy.deepcopy(app.openapi())
spec["info"]["version"] = "contract"

target = Path(__file__).resolve().parents[2] / "openapi" / "rrc-api.json"
target.write_text(json.dumps(spec, sort_keys=True, indent=2) + "\n")
print(target)
