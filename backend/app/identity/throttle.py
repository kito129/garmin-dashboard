"""Failed logins per email, counted in memory, which is enough while one api process runs."""

import hashlib
import math
import threading
import time
from collections.abc import Callable

MAX_FAILURES = 10
WINDOW_S = 15 * 60


class LoginThrottle:
    def __init__(self, clock: Callable[[], float] = time.monotonic) -> None:
        self._clock = clock
        self._lock = threading.Lock()
        self._attempts: dict[str, list[float]] = {}

    def __len__(self) -> int:
        """The number of emails being counted."""
        return len(self._attempts)

    def attempt(self, email: str) -> int | None:
        """Count a login attempt, or refuse it with the number of seconds to wait.

        The attempt is counted before the password is checked and cleared by succeeded(), so that guesses sent
        at the same time cannot all pass the check.
        """
        key = self._key(email)
        with self._lock:
            now = self._clock()
            self._drop_expired(now)
            times = self._attempts.setdefault(key, [])
            if len(times) >= MAX_FAILURES:
                return max(1, math.ceil(times[0] + WINDOW_S - now))
            times.append(now)
            return None

    def succeeded(self, email: str) -> None:
        with self._lock:
            self._attempts.pop(self._key(email), None)

    def clear(self) -> None:
        with self._lock:
            self._attempts.clear()

    def _drop_expired(self, now: float) -> None:
        for key, times in list(self._attempts.items()):
            recent = [at for at in times if now - at < WINDOW_S]
            if recent:
                self._attempts[key] = recent
            else:
                del self._attempts[key]

    @staticmethod
    def _key(email: str) -> str:
        # A digest, so a very long email takes no more memory than a short one.
        return hashlib.sha256(email.encode(errors="replace")).hexdigest()


login_throttle = LoginThrottle()
