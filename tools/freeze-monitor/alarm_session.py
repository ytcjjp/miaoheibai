"""A latched reminder session that ends only when monitoring stops."""

from math import isfinite


class AlarmSession:
    def __init__(self, interval_seconds=120):
        if not isfinite(interval_seconds) or interval_seconds <= 0:
            raise ValueError("interval_seconds must be positive and finite")
        self.interval_seconds = interval_seconds
        self.clear()

    def trigger(self, region_id: int, now: float) -> None:
        if not isfinite(now):
            raise ValueError("now must be finite")
        if self.started_at is None:
            self.started_at = now
            self.next_due = now
        self.triggered_regions.add(region_id)

    def due(self, now: float) -> bool:
        return self.next_due is not None and now >= self.next_due

    def mark_attempted(self, now: float) -> None:
        if not self.due(now):
            raise ValueError("no reminder is due")
        self.next_due = now + self.interval_seconds

    def clear(self) -> None:
        self.started_at = None
        self.next_due = None
        self.triggered_regions: set[int] = set()
