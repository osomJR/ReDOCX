"""Optional lossy notification. Workers always poll PostgreSQL."""

import os
import re
from urllib.parse import urlsplit


class JobSignals:
    def __init__(self, client=None, namespace="default"):
        if not re.fullmatch("[a-z0-9_-]{1,48}", namespace):
            raise ValueError("invalid signal namespace")
        self.client = client
        self.channel = f"redocx:{namespace}:jobs:wake:v1"

    @classmethod
    def from_env(cls):
        url = os.getenv("REDOCX_JOB_SIGNAL_REDIS_URL", "").strip()
        if not url:
            return cls()
        if urlsplit(url).scheme != "rediss" and urlsplit(url).hostname not in (
            "localhost",
            "127.0.0.1",
            "::1",
        ):
            raise ValueError("use TLS for remote Redis")
        import redis

        return cls(
            redis.Redis.from_url(
                url, socket_timeout=2, socket_connect_timeout=2, max_connections=4
            ),
            os.environ["REDOCX_JOB_SIGNAL_NAMESPACE"],
        )

    def notify(self):
        if self.client is None:
            return False
        try:
            self.client.publish(self.channel, b"wake")
            return True
        except Exception:
            return False

    def close(self):
        if self.client is not None:
            self.client.close()
