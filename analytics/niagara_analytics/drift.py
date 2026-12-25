"""Per-room change detection on the nightly forecast error, with river.

Each room's daily mean forecast error is standardised against that room's own running mean and spread
(river.stats), so the test adapts to how noisy that room normally is, then fed to a Page-Hinkley test
(river.drift). A flagged room's envelope parameters are widened so it can re-learn.
"""

from __future__ import annotations
import numpy as np
from river.drift import PageHinkley
from river.stats import Mean, Var
from .config import Config


class DriftMonitor:
    def __init__(self, cfg: Config, n_rooms: int):
        d = cfg.drift
        self.enabled, self.warmup = d.enabled, d.min_nights
        self.mean = [Mean() for _ in range(n_rooms)]
        self.var = [Var() for _ in range(n_rooms)]
        self.detectors = [
            PageHinkley(min_instances=d.min_nights, delta=d.delta_sd, threshold=d.threshold_sd, alpha=d.alpha)
            for _ in range(n_rooms)
        ]

    def observe(self, errors) -> list[int]:
        """Feed one day's mean forecast error per room (°F); returns rooms whose error has drifted."""
        flagged = []
        for r, e in enumerate(np.asarray(errors, float)):
            if not self.enabled or np.isnan(e):
                continue
            sd = self.var[r].get() ** 0.5
            z = (e - self.mean[r].get()) / sd if self.mean[r].n >= self.warmup and sd > 0 else 0.0
            self.mean[r].update(e)
            self.var[r].update(e)
            self.detectors[r].update(z)
            if self.detectors[r].drift_detected:
                flagged.append(r)
        return flagged
