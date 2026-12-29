"""Vercel function for /api/config. The logic lives in server.py."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from server import Handler  # noqa: E402


class handler(Handler):
    protocol_version = "HTTP/1.0"
