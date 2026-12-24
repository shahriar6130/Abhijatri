"""Print a new VAPID key pair for Web Push (TM-F27) as environment lines.

    python scripts/generate_vapid_keys.py

Put both lines in the server's environment (never in git). Changing the pair later makes every browser
subscribe again, so generate it once per environment.
"""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.notify.webpush import generate_keys  # noqa: E402

if __name__ == "__main__":
    public, private = generate_keys()
    print(f"VAPID_PUBLIC_KEY={public}")
    print(f"VAPID_PRIVATE_KEY={private}")
