"""Per-room change detection on nightly prediction error, with river's Page-Hinkley test."""
from __future__ import annotations
import numpy as np
from river.drift import PageHinkley
from .config import Config


class DriftMonitor:
    def __init__(self, cfg: Config, n_rooms: int):
        d = cfg.drift
        self.enabled = d.enabled
        self.detectors = [PageHinkley(min_instances=d.min_nights, delta=d.delta_f_per_h, threshold=d.threshold_f_per_h, alpha=d.alpha)
                          for _ in range(n_rooms)]

    def observe(self, errors) -> list[int]:
        """Feed one night's mean prediction error per room; returns rooms whose error has drifted."""
        flagged = []
        for r, (det, e) in enumerate(zip(self.detectors, np.asarray(errors))):
            if not self.enabled or np.isnan(e):
                continue
            det.update(float(e))
            if det.drift_detected:
                flagged.append(r)
        return flagged
