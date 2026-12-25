"""Query-string helpers and interval inference, independent of storage."""


def csv(s):
    return [v for v in (s or "").split(",") if v]


def bounded(s, default, minimum, maximum):
    return max(minimum, min(maximum, int(s or default)))


def interval_query(rows, profile):
    """Query time-aligned observations, preserving incomplete/unknown gaps."""
    active = profile["state_signal"]
    counter = profile.get("counter_signal")
    pairs = {}
    for r in sorted(rows, key=lambda r: r["time"]):
        pairs.setdefault(r["time"], {})[r["signal_id"]] = r
    old = None
    old_count = None
    start = None
    cycles = []
    for at, r in pairs.items():
        a = r.get(active, {})
        n = r.get(counter, {}) if counter else {}
        state = a.get("value_bool") if a.get("quality") == "good" else None
        count = n.get("value_number") if n.get("quality") == "good" else None
        delta = count - old_count if count is not None and old_count is not None else None
        gap = (
            old is None
            or state is None
            or old[1] is None
            or (at - old[0]).total_seconds() > profile["max_gap_seconds"]
            or bool(counter and (delta is None or delta < 0 or delta > 1 or delta == 1 and old[1] == state))
        )
        if gap:
            if start:
                cycles.append(dict(start, stop_time=at, duration_seconds=None, completeness="gap"))
            start = dict(start_time=at, completeness="partial") if state is True else None
        elif state is True and old[1] is False:
            start = dict(start_time=at, completeness="observed")
        elif state is False and old[1] is True and start:
            cycles.append(
                dict(
                    start,
                    stop_time=at,
                    duration_seconds=(at - start["start_time"]).total_seconds()
                    if start["completeness"] == "observed"
                    else None,
                )
            )
            start = None
        old = (at, state)
        old_count = count
    if start:
        cycles.append(dict(start, stop_time=None, duration_seconds=None))
    measured = [
        c["duration_seconds"] for c in cycles if c["completeness"] == "observed" and c["duration_seconds"] is not None
    ]
    return dict(
        profile=profile["id"],
        cycles=list(reversed(cycles))[:200],
        summary=dict(
            count=len(measured),
            avg_minutes=sum(measured) / len(measured) / 60 if measured else None,
            short_cycles=sum(d < profile["short_seconds"] for d in measured),
        ),
    )
