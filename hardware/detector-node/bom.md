# Bill of materials — one detector

Prices are rough guides (USD, small quantities, online or Tashkent electronics shops) and
change often. Check before ordering.

| # | Part | Qty | Approx. price | Notes |
|---|---|---|---|---|
| 1 | ESP32 DevKitC (ESP32-WROOM-32) | 1 | $5–8 | Fine for the prototype. For months on a battery see *Power budget* below |
| 2 | Capacitive soil-moisture sensor v2.0 | 1 | $1–3 | Capacitive, not the resistive fork type, which corrodes within weeks |
| 3 | DS18B20 waterproof probe (1 m cable) | 1 | $2–3 | Soil temperature, buried next to the moisture sensor |
| 4 | SHT31 breakout (I²C) | 1 | $3–6 | Air temperature and humidity; more accurate and stable than a DHT22 |
| 5 | 18650 Li-ion cell, 2500–3500 mAh | 1 | $3–6 | Buy a protected cell from a known brand |
| 6 | 18650 holder with leads | 1 | $0.5 | |
| 7 | TP4056 charger module **with protection** (DW01) | 1 | $0.5–1 | Charges the cell from the panel; cuts off a deep discharge |
| 8 | Solar panel 6 V, 1–2 W | 1 | $3–6 | One panel keeps a sleeping detector running |
| 9 | MCP1700-3302 or HT7333 LDO regulator (3.3 V, low quiescent) | 1 | $0.5 | Powers the ESP32 from the cell (see wiring) |
| 10 | Resistors 100 kΩ | 2 | — | Battery voltage divider |
| 11 | Resistor 4.7 kΩ | 1 | — | DS18B20 pull-up |
| 12 | Capacitors 10 µF + 100 nF | 2 | — | Next to the regulator output |
| 13 | IP65 junction box ~100×100×70 mm | 1 | $3–5 | With cable glands |
| 14 | Cable glands PG7 | 3 | $1 | Soil sensor, temperature probe, solar cable |
| 15 | Small radiation shield for the SHT31 (or a white vented cap) | 1 | $0–3 | Keeps sun off the air sensor; DIY from stacked white plates |
| 16 | Mounting stake (wood/steel, 1–1.2 m) + cable ties | 1 | $2 | |
| 17 | Perfboard, JST/Dupont connectors, wire | — | $2 | |

**Total: roughly $30–50 per detector.**

## Power budget

| Mode | Current (DevKitC) | Current (low-power board*) |
|---|---|---|
| Deep sleep | ~8–12 mA (USB-serial chip + regulator stay on) | ~10–60 µA |
| Measure (~2 s every 10 min) | ~50 mA | ~50 mA |
| Wi-Fi upload (~5 s per hour) | ~150 mA | ~150 mA |

*e.g. FireBeetle ESP32, LOLIN D32, or a bare ESP32-WROOM module on your own board.

- **DevKitC:** sleep current dominates. About 10 mA × 24 h ≈ 240 mAh/day, so a 3000 mAh
  cell lasts about 10 days without sun. Fine for a demo, and the 1–2 W panel usually covers it.
- **Low-power board:** about 3–5 mAh/day, so months on one charge.
