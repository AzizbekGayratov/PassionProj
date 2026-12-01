# data/ — single source of truth

Both the web app (demo mode) and the backend read from this folder. Never copy these
files somewhere else; import or load them from here.

| Path | Contents | Real or demo |
|---|---|---|
| `fields.geojson` | Field boundaries + properties (id, name, crop, area, village) | Demo polygons now, real boundaries later |
| `timeseries/` | Per-field satellite observations, ground readings, irrigation events (CSV) | Demo now, GEE exports later |
| `demo/` | `detectors.json`, `reports.json`, `alert-cases.json` | Always demo |

Every record has a `source` field; anything that is not `"Sentinel-2"` or a real device is
shown in the UI as **Demo data**.

The exact formats are in [docs/data-format.md](../docs/data-format.md).
