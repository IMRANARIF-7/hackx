"""Matching helpers for Poori Dihari.

Currently holds the geometry shared by the referee and the (upcoming) top-5
match filter. Rule 1: only the top 5 matches from this module negotiate.
"""

from __future__ import annotations

from math import asin, cos, radians, sin, sqrt
from typing import Any, Mapping

EARTH_RADIUS_KM = 6371.0


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Great-circle distance between two points in kilometres."""
    la1, lo1, la2, lo2 = map(radians, (lat1, lon1, lat2, lon2))
    h = sin((la2 - la1) / 2) ** 2 + cos(la1) * cos(la2) * sin((lo2 - lo1) / 2) ** 2
    return 2 * EARTH_RADIUS_KM * asin(sqrt(h))


def distance_km(a: Mapping[str, Any], b: Mapping[str, Any]) -> float:
    """Distance between two rows that carry ``lat`` and ``lon`` (0 if missing)."""
    if a.get("lat") is None or b.get("lat") is None:
        return 0.0
    return haversine_km(a["lat"], a["lon"], b["lat"], b["lon"])
