# ESP32 pin map

Source of truth in code: `firmware/detector-node/include/config.h`.

| ESP32 pin | Connected to | Direction | Why this pin |
|---|---|---|---|
| GPIO 34 | Soil sensor AOUT | analog in | ADC1. ADC2 pins don't work while Wi-Fi is on |
| GPIO 25 | Soil sensor VCC | digital out | Sensor powered only while measuring (≈ 5 mA saved, less electrode wear) |
| GPIO 35 | Battery divider midpoint | analog in | ADC1, input-only pin |
| GPIO 4 | DS18B20 DATA (+ 4.7 kΩ to 3.3 V) | 1-Wire | Any free GPIO works |
| GPIO 21 | SHT31 SDA | I²C | ESP32 default I²C pins |
| GPIO 22 | SHT31 SCL | I²C | |
| GPIO 2 | On-board LED | digital out | Status blinks (see below) |
| GPIO 0 | On-board BOOT button | digital in | Calibration (press within 3 s after power-up) |
| 3V3 | DS18B20 VCC, SHT31 VIN, pull-up | power | |
| GND | All grounds, battery − | power | One common ground |

Avoid GPIO 6–11 (internal flash), GPIO 12 at boot (flash voltage strap), and ADC2 pins
(0, 2, 4, 12–15, 25–27) for **analog** use while Wi-Fi is on. GPIO 4 and 25 are used here
only as digital pins, which is fine.

## LED signals

| Pattern | Meaning |
|---|---|
| Fast blinks for 3 s after power-up | Calibration window: press BOOT now to calibrate |
| 3 slow blinks | Calibration saved |
| 10 very fast blinks | Calibration rejected (dry and wet too similar) |
| 5 fast blinks | Error this cycle (sensor, Wi-Fi or server); readings stay buffered |
