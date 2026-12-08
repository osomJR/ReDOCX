"""Advisory wakeups only. No job data, authorization, capacity or leases in Redis."""
from __future__ import annotations
import logging
import os
import re
import time
from urllib.parse import urlsplit

log = logging.getLogger(__name__)


class JobSignals:
    def __init__(self, client=None, namespace='staging'):
        if not re.fullmatch(r'[a-z0-9-]{1,40}', namespace):
            raise ValueError('Invalid job signal namespace')
        self.client = client
        self.channel = f'redocx:jobs:v1:{namespace}:wake'

    @classmethod
    def from_env(cls):
        url = os.getenv('REDOCX_JOB_SIGNAL_REDIS_URL', '').strip()
        namespace = os.getenv('REDOCX_JOB_SIGNAL_NAMESPACE', 'staging')
        if not url:
            return cls(namespace=namespace)
        parsed = urlsplit(url)
        # Do not accept query-string overrides of TLS verification or timeouts.
        if parsed.scheme != 'rediss' or not parsed.hostname or parsed.query or parsed.fragment:
            raise ValueError('Use a TLS Redis connection URL without query overrides')
        import redis
        client = redis.Redis.from_url(url, socket_timeout=2,
            socket_connect_timeout=2, ssl_cert_reqs='required',
            ssl_check_hostname=True, max_connections=4,
            retry_on_timeout=False, health_check_interval=30)
        return cls(client, namespace)

    def notify(self):
        """Call AFTER database commit. Failure never changes job acceptance."""
        if self.client is None:
            return False
        try:
            self.client.publish(self.channel, 'wake')
            return True
        except Exception:
            log.warning('Job signal unavailable; PostgreSQL polling remains authoritative')
            return False

    def close(self):
        if self.client is not None:
            self.client.close()
            self.client.connection_pool.disconnect()


class WakeWaiter:
    """One per future worker. Always return by poll deadline plus bounded I/O.

    Construct before first claim. A missed/duplicated signal is harmless.
    Caller must poll PostgreSQL after EVERY return, including Redis failure.
    """
    def __init__(self, signals):
        self.signals = signals
        self.subscription = None
        self.retry_at = 0.0

    def wait(self, seconds=10):
        if not 0.1 <= seconds <= 60:
            raise ValueError('poll interval outside bounds')
        deadline = time.monotonic() + seconds
        if self.signals.client is not None and time.monotonic() >= self.retry_at:
            try:
                if self.subscription is None:
                    self.subscription = self.signals.client.pubsub(ignore_subscribe_messages=True)
                    self.subscription.subscribe(self.signals.channel)
                    # Close the poll/subscribe race: immediately poll once subscribed.
                    return
                while (remaining := deadline - time.monotonic()) > 0:
                    msg = self.subscription.get_message(timeout=min(remaining, 1))
                    if msg and msg.get('type') == 'message':
                        return
            except Exception:
                self.close()
                self.retry_at = time.monotonic() + 30
        time.sleep(max(0, deadline - time.monotonic()))

    def close(self):
        sub, self.subscription = self.subscription, None
        if sub is not None:
            try:
                sub.close()
            except Exception:
                pass
