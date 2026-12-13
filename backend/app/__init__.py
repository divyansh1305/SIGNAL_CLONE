"""Signal clone backend package.

Loads backend/.env (KEY=value lines) into the environment before anything reads it,
so secrets such as GIPHY_API_KEY stay out of the code. Real environment variables
(e.g. set on Render) win over the file.
"""

import os
from pathlib import Path

_env = Path(__file__).resolve().parent.parent / ".env"
if _env.exists():
    for line in _env.read_text().splitlines():
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            key, value = line.split("=", 1)
            os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))
