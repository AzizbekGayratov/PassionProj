"""The alert rule, in Python. Plain-language description: docs/data-format.md#alert-rule.

This is a line-by-line port of apps/web/src/data/alerts.ts. Both versions must pass
data/demo/alert-cases.json (tests/test_alerts.py and apps/web/src/data/alerts.test.ts),
and both read their settings from data/alert-settings.json.

Each field is compared with ITS OWN recent NDMI baseline. A satellite anomaly alone is
never enough for "inspect": the ground sensor must show low soil moisture, and the field
must not have been irrigated recently.
"""

import json
import math
from decimal import ROUND_HALF_UP, Decimal
from datetime import date
from typing import Any

from .config import DATA_DIR

SETTINGS: dict[str, Any] = {
    k: v for k, v in json.loads((DATA_DIR / "alert-settings.json").read_text(encoding="utf-8")).items() if not k.startswith("_")
}


def _day(iso: str) -> int:
    """Day number of an ISO date or timestamp (only the date part counts)."""
    return date.fromisoformat(iso[:10]).toordinal()


def _mean(values: list[float]) -> float:
    """Adds numbers one by one, exactly like the TypeScript version. (Python's sum(), fmean()
    and pstdev() use extra-precise summation, which can change the last rounded digit.)"""
    total = 0.0
    for v in values:
        total += v
    return total / len(values)


def _std(values: list[float]) -> float:
    m = _mean(values)
    return math.sqrt(_mean([(v - m) ** 2 for v in values]))


def _round(value: float, digits: int) -> float:
    """Same as JavaScript's Number(value.toFixed(digits)): rounds the exact binary value half-up.
    (Python's round() uses "banker's rounding", which can differ in the last digit.)"""
    exact = Decimal(value).quantize(Decimal(1).scaleb(-digits), rounding=ROUND_HALF_UP)
    return float(exact) + 0.0  # "+ 0.0" turns -0.0 into 0.0, matching the TypeScript version


def _js_round(value: float) -> int:
    """Same as JavaScript's Math.round(): halves go towards +infinity."""
    return int(math.floor(value + 0.5))


def assess_field(
    field: dict[str, Any],
    observations: list[dict[str, Any]],
    readings: list[dict[str, Any]],
    irrigation: list[dict[str, Any]],
    as_of: str,
    settings: dict[str, float] = SETTINGS,
) -> dict[str, Any]:
    """Returns an assessment with the same keys as the TypeScript Assessment type."""
    today = _day(as_of)

    # 1. Clear-sky images up to the evaluation date, oldest first.
    clear = sorted(
        (o for o in observations if o["cloud_pct"] <= settings["MAX_CLOUD_PCT"] and _day(o["date"]) <= today),
        key=lambda o: o["date"],
    )
    latest = clear[-1] if clear else None

    # 2. Baseline = clear images in the BASELINE_DAYS before the latest image.
    baseline = (
        [o for o in clear if 0 < _day(latest["date"]) - _day(o["date"]) <= settings["BASELINE_DAYS"]] if latest else []
    )

    # 3. Ground sensor: mean soil moisture over the last SOIL_DAYS.
    #    Honesty rule: once a field has REAL satellite data, demo sensor readings are ignored,
    #    so an alert never mixes real and invented data.
    real_satellite = any(o.get("source") not in (None, "demo") for o in observations)
    recent_soil = [
        r["soil_moisture"]
        for r in readings
        if not (real_satellite and r.get("source") == "demo") and 0 <= today - _day(r["timestamp"]) < settings["SOIL_DAYS"]
    ]
    soil_moisture = _round(_mean(recent_soil), 1) if recent_soil else None

    # 4. Irrigation: days since the most recent event on or before today.
    # (demo irrigation events are ignored on real-satellite fields, like demo sensor readings)
    past = [_day(e["date"]) for e in irrigation if not (real_satellite and e.get("source") == "demo") and _day(e["date"]) <= today]
    days_since_irrigation = today - max(past) if past else None
    irrigated_recently = days_since_irrigation is not None and days_since_irrigation <= settings["IRRIGATION_WINDOW_DAYS"]

    soil_low = None if soil_moisture is None else soil_moisture < field["refill_point_pct"]

    evidence: dict[str, Any] = {
        "image_date": latest["date"] if latest else None,
        "cloud_pct": latest["cloud_pct"] if latest else None,
        "ndmi_latest": latest["ndmi"] if latest else None,
        "ndmi_baseline_mean": None,
        "ndmi_z": None,
        "ndmi_pct_drop": None,
        "baseline_count": len(baseline),
        "soil_moisture": soil_moisture,
        "refill_point_pct": field["refill_point_pct"],
        "days_since_irrigation": days_since_irrigation,
    }

    def result(level: str, satellite_anomaly: bool | None, no_data_reason: str | None = None) -> dict[str, Any]:
        return {
            "field_id": field["id"],
            "as_of": as_of,
            "level": level,
            "no_data_reason": no_data_reason,
            "checks": {"satellite_anomaly": satellite_anomaly, "soil_low": soil_low, "irrigated_recently": irrigated_recently},
            "evidence": evidence,
        }

    # Outside the growing season fields are bare, dormant or under snow: the rule doesn't apply.
    if int(as_of[5:7]) not in settings["GROWING_SEASON_MONTHS"]:
        return result("no_data", None, "off_season")
    if latest is None or today - _day(latest["date"]) > settings["STALE_DAYS"]:
        return result("no_data", None, "stale_image")
    if len(baseline) < settings["MIN_BASELINE_OBS"]:
        return result("no_data", None, "short_baseline")

    # 5. How unusual is the latest NDMI compared with this field's own baseline?
    values = [o["ndmi"] for o in baseline]
    baseline_mean = _mean(values)
    z = (latest["ndmi"] - baseline_mean) / max(_std(values), settings["MIN_STD"])
    evidence["ndmi_baseline_mean"] = _round(baseline_mean, 3)
    evidence["ndmi_z"] = _round(z, 2)
    evidence["ndmi_pct_drop"] = (
        _js_round((baseline_mean - latest["ndmi"]) / abs(baseline_mean) * 100) if baseline_mean != 0 else None
    )

    satellite_anomaly = z <= settings["Z_THRESHOLD"]

    # 6. Combine the checks.
    if satellite_anomaly and soil_low is True and not irrigated_recently:
        return result("inspect", True)
    if satellite_anomaly:
        return result("watch", True)
    if soil_low is True and not irrigated_recently:
        return result("watch", False)
    return result("ok", False)


def explain_en(a: dict[str, Any]) -> tuple[str, str]:
    """English reason + recommendation for API users. (The web app builds its own text,
    in English or Uzbek, from the same evidence.)"""
    e, c = a["evidence"], a["checks"]
    days = int(SETTINGS["BASELINE_DAYS"])
    parts: list[str] = []
    if a["no_data_reason"] == "off_season":
        parts.append("Outside the growing season (March-October): no alerts are given.")
    elif a["no_data_reason"] == "stale_image":
        parts.append(f"The latest clear satellite image ({e['image_date']}) is too old to judge.")
    elif a["no_data_reason"] == "short_baseline":
        parts.append(f"Only {e['baseline_count']} clear images in the previous {days} days: not enough for a baseline.")
    elif c["satellite_anomaly"]:
        parts.append(f"NDMI is {e['ndmi_pct_drop']}% below this field's own average of the previous {days} days (z = {e['ndmi_z']}).")
    else:
        parts.append(f"NDMI is within the normal range of this field's previous {days} days.")

    if c["soil_low"] is None:
        parts.append("There is no ground sensor on this field.")
    else:
        relation = "below" if c["soil_low"] else "above"
        parts.append(f"Soil moisture is {e['soil_moisture']}%, {relation} the refill point of {e['refill_point_pct']:g}%.")

    if e["days_since_irrigation"] is None:
        parts.append("No irrigation has been recorded.")
    elif e["days_since_irrigation"] == 0:
        parts.append("The field was irrigated today.")
    else:
        parts.append(f"Last irrigation was {e['days_since_irrigation']} days ago.")

    recommendation = {
        "inspect": "Inspection recommended: check the crop, the soil, the irrigation schedule and canal supply.",
        "watch": "Watch: check again after the next clear image or sensor reading, or visit the field.",
        "ok": "No anomaly: continue normal monitoring.",
        "no_data": "Wait for the next clear image, or check the field directly.",
    }[a["level"]]
    return " ".join(parts), recommendation
