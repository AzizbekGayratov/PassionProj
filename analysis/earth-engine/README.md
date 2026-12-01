# analysis/earth-engine — Google Earth Engine scripts

Placeholder. The Sentinel-2 NDVI / NDMI / NDWI scripts from the published paper
(Kashkadarya cropland, 2023–2025) go here.

Planned workflow:

1. Run the GEE script for the field polygons in `data/fields.geojson`.
2. Export per-field, per-date mean NDVI, NDMI and cloud percentage as CSV.
3. Save the export in `analysis/exports/`, then copy or convert it into
   `data/timeseries/observations.csv` using the format in `docs/data-format.md`
   (with `source` = `Sentinel-2`).

Index definitions (Sentinel-2 bands):

- NDVI = (B8 − B4) / (B8 + B4)
- NDMI = (B8 − B11) / (B8 + B11)
- NDWI = (B3 − B8) / (B3 + B8)
