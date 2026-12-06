# Enclosure and installation

## Box

- IP65 junction box, electronics on a perfboard screwed to the lid or base.
- Cables leave through **PG7 cable glands at the bottom** with a drip loop, so water runs
  off the cable instead of into the box.
- Add a small silica-gel bag. A tiny vent (Gore-type membrane, or a covered hole at the
  bottom) stops condensation from building up in the daily heat cycle.
- Mount the box ~1 m above ground on a stake, facing north in the shade of the panel, so it
  doesn't cook in the sun (summer air near Shahrisabz reaches 40 °C+).
- The 18650 cell shouldn't be charged below 0 °C. That rarely matters in the growing
  season, but don't leave it charging outdoors in winter.

## Sensors in the field

- **Soil-moisture sensor:** vertical, in the **root zone** (≈ 15–25 cm for maize/cotton),
  between plants in the row, not in the furrow bottom where irrigation water stands.
  Push it into undisturbed soil and press the soil back firmly; air gaps give false-dry
  readings. Keep the electronics end above the surface, or seal it with heat-shrink and
  silicone, because the top of the v2.0 board is not waterproof.
- **DS18B20:** at the same depth, 5–10 cm away from the moisture sensor.
- **SHT31:** in the radiation shield, 1.5–2 m above ground, away from the box's warm side.
- **Panel:** facing south, tilted ~40° (Shahrisabz latitude ≈ 39° N), clear of crop shade
  late in the season (maize grows above 2 m).
- Mark the stake clearly so machinery and harvest crews avoid it.

## One detector per field

The backend links each detector to one field (`data/demo/detectors.json`). Put it in a
spot that is typical for the field, not at the edge, the lowest corner or next to the
canal inlet.
