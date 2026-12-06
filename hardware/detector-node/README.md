# hardware/detector-node — the field detector

A low-cost (~$30–50), solar-powered station that measures **soil moisture, soil
temperature, air temperature and humidity** every 10 minutes and uploads to the backend
about once an hour. It keeps readings in flash while there's no Wi-Fi.

| Document | Contents |
|---|---|
| [bom.md](bom.md) | Parts list, prices, power budget |
| [pin-map.md](pin-map.md) | Which ESP32 pin does what, LED signals |
| [wiring.md](wiring.md) | Wiring diagram and step-by-step connections |
| [enclosure.md](enclosure.md) | Box, weatherproofing, where and how deep to install sensors |
| [test-plan.md](test-plan.md) | Bench, offline, calibration, power and field tests |

Firmware: [firmware/detector-node](../../firmware/detector-node/README.md).

**Status:** designed, not yet built. The firmware is written but **not yet compiled or
run on real hardware**. Until then, `tools/simulator` stands in for the detectors.
