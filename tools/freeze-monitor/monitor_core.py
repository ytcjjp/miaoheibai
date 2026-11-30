"""Screen-region stillness detection, independent of capture and notification code."""

from dataclasses import dataclass
from math import ceil, isfinite


@dataclass(frozen=True)
class UpdateResult:
    region_id: int
    elapsed: float
    changed: bool
    frozen: bool
    newly_frozen: bool


@dataclass
class _RegionState:
    reference: bytes | None = None
    last_movement: float | None = None
    last_update: float | None = None
    frozen: bool = False


class RegionMonitor:
    """Raise one freeze event per episode until meaningful motion re-arms it."""

    def __init__(
        self,
        region_ids=range(1, 6),
        freeze_seconds=60,
        changed_pixel_fraction=0.01,
        pixel_delta=12,
    ):
        if not isfinite(freeze_seconds) or freeze_seconds <= 0:
            raise ValueError("freeze_seconds must be positive and finite")
        if not isfinite(changed_pixel_fraction) or not 0 < changed_pixel_fraction <= 1:
            raise ValueError("changed_pixel_fraction must be in (0, 1]")
        if not isinstance(pixel_delta, int) or not 1 <= pixel_delta <= 255:
            raise ValueError("pixel_delta must be an integer from 1 to 255")

        ids = tuple(region_ids)
        if not ids or len(set(ids)) != len(ids):
            raise ValueError("region_ids must be nonempty and unique")
        self.freeze_seconds = freeze_seconds
        self.changed_pixel_fraction = changed_pixel_fraction
        self.pixel_delta = pixel_delta
        self._states = {region_id: _RegionState() for region_id in ids}

    def update(self, region_id: int, sample: bytes, now: float) -> UpdateResult:
        state = self._states[region_id]
        if not isinstance(sample, bytes) or not sample:
            raise ValueError("sample must be nonempty grayscale bytes")
        if not isfinite(now) or (state.last_update is not None and now < state.last_update):
            raise ValueError("now must be finite and nondecreasing for this region")
        if state.reference is not None and len(sample) != len(state.reference):
            raise ValueError("sample size changed; reset the region before resizing")

        if state.reference is None:
            state.reference = sample
            state.last_movement = now
            state.last_update = now
            return UpdateResult(region_id, 0.0, False, False, False)

        threshold = ceil(len(sample) * self.changed_pixel_fraction)
        changed_pixels = 0
        for before, after in zip(state.reference, sample):
            if abs(before - after) >= self.pixel_delta:
                changed_pixels += 1
                if changed_pixels >= threshold:
                    break
        changed = changed_pixels >= threshold
        if changed:
            state.reference = sample
            state.last_movement = now
            state.frozen = False

        state.last_update = now
        elapsed = now - state.last_movement
        newly_frozen = not state.frozen and elapsed >= self.freeze_seconds
        if newly_frozen:
            state.frozen = True
        return UpdateResult(region_id, elapsed, changed, state.frozen, newly_frozen)

    def reset(self, region_id: int) -> None:
        self._states[region_id] = _RegionState()

    def reset_all(self) -> None:
        for region_id in self._states:
            self.reset(region_id)
