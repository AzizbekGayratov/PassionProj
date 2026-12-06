"""Parsing CDSE Statistical API answers (no network: a recorded-shape sample)."""

from app.satellite import parse_statistics


def _image(day: str, ndvi_x_clear: float, ndmi_x_clear: float, clear: float, ndvi_all: float, ndmi_all: float) -> dict:
    stat = lambda v: {"stats": {"mean": v, "sampleCount": 1000, "noDataCount": 139}}
    return {
        "interval": {"from": f"{day}T00:00:00Z", "to": f"{day}T23:59:59Z"},
        "outputs": {
            "weighted": {"bands": {"B0": stat(ndvi_x_clear), "B1": stat(ndmi_x_clear), "B2": stat(clear)}},
            "all": {"bands": {"B0": stat(ndvi_all), "B1": stat(ndmi_all)}},
        },
    }


def test_clear_image():
    [image] = parse_statistics({"data": [_image("2026-08-31", 0.699, 0.236, 1.0, 0.699, 0.236)]})
    assert image == {"date": "2026-08-31", "ndvi": 0.699, "ndmi": 0.236, "cloud_pct": 0}


def test_partly_cloudy_image_averages_clear_pixels_only():
    # 40% of the field is clear; the clear pixels average NDVI 0.70 → mean(ndvi × clear) = 0.28
    [image] = parse_statistics({"data": [_image("2026-04-18", 0.28, 0.10, 0.4, 0.43, 0.12)]})
    assert image["ndvi"] == 0.7 and image["ndmi"] == 0.25 and image["cloud_pct"] == 60


def test_fully_cloudy_image_is_kept_as_cloudy():
    [image] = parse_statistics({"data": [_image("2026-03-04", 0.0, 0.0, 0.0, 0.023, -0.01)]})
    assert image["cloud_pct"] == 100 and image["ndvi"] == 0.023  # ignored by the alert rule (cloud > 20%)


def test_empty_or_broken_intervals_are_skipped():
    no_data = _image("2026-03-05", 0.0, 0.0, float("nan"), float("nan"), float("nan"))
    broken = {"interval": {"from": "2026-03-06T00:00:00Z"}, "outputs": {}}
    assert parse_statistics({"data": [no_data, broken]}) == []
