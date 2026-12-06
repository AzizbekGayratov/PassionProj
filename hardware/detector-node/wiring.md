# Wiring

```mermaid
flowchart LR
    PV["Solar panel 6 V"] -->|"IN+ / IN−"| CHG["TP4056 + protection"]
    CHG -->|"B+ / B−"| BAT["18650 cell"]
    CHG -->|"OUT+"| LDO["3.3 V LDO<br/>MCP1700 / HT7333"]
    LDO -->|"3V3"| ESP["ESP32<br/>3V3 pin"]
    CHG -->|"OUT+"| DIV["100k / 100k divider"]
    DIV -->|"midpoint"| G35["GPIO 35"]
    ESP --- G35
    G25["GPIO 25"] -->|"VCC"| SOIL["Capacitive soil sensor"]
    SOIL -->|"AOUT"| G34["GPIO 34"]
    ESP --- G25
    ESP --- G34
    ESP -->|"GPIO 4 + 4.7k pull-up"| DS["DS18B20 probe"]
    ESP -->|"GPIO 21 SDA / 22 SCL"| SHT["SHT31"]
```

## Connections

**Power**
1. Solar panel + / − → TP4056 `IN+` / `IN−`.
2. 18650 cell → TP4056 `B+` / `B−`.
3. TP4056 `OUT+` → LDO input; LDO output → ESP32 **3V3** pin (not VIN/5V); `OUT−` → GND.
   Put 10 µF + 100 nF capacitors from LDO output to GND, close to the ESP32.
4. Battery voltage: TP4056 `OUT+` → 100 kΩ → **GPIO 35** → 100 kΩ → GND.
   The firmware doubles the measured voltage.

> With the DevKitC you can also power it from USB while testing on the desk. Never connect
> USB and the 3V3 supply at the same time.

**Soil moisture (capacitive v2.0)**
- VCC → **GPIO 25** (powered only while measuring), GND → GND, AOUT → **GPIO 34**.

**Soil temperature (DS18B20, 3 wires)**
- Red → 3V3, black → GND, yellow (data) → **GPIO 4**, plus **4.7 kΩ** between data and 3V3.

**Air temperature and humidity (SHT31)**
- VIN → 3V3, GND → GND, SDA → **GPIO 21**, SCL → **GPIO 22** (address 0x44, ADDR pin to GND).

## Checks before closing the box

- With a multimeter: 3.3 V on the 3V3 pin, about half the cell voltage on GPIO 35.
- Serial monitor (`pio device monitor`) shows sensible values for all four readings.
- See [test-plan.md](test-plan.md).
