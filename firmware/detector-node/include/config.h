// Settings that are the same for every detector. Per-device values (Wi-Fi, device id,
// token) live in secrets.h, which is not committed.
#pragma once

#define FIRMWARE_VERSION "0.1.0"

// ---------------------------------------------------------------- pins (see hardware/detector-node/pin-map.md)
#define PIN_STATUS_LED 2      // on-board LED
#define PIN_BOOT_BUTTON 0     // hold at power-up to start soil calibration
#define PIN_SOIL_POWER 25     // powers the soil sensor only while measuring (less power, less corrosion)
#define PIN_SOIL_ANALOG 34    // ADC1 (ADC2 can't be used while Wi-Fi is on)
#define PIN_BATTERY_ANALOG 35 // ADC1, battery through a 100k/100k divider
#define PIN_ONE_WIRE 4        // DS18B20 soil temperature (4.7k pull-up to 3.3 V)
#define PIN_I2C_SDA 21        // SHT31 air temperature / humidity
#define PIN_I2C_SCL 22
#define SHT31_ADDRESS 0x44

// ---------------------------------------------------------------- timing
#define MEASURE_INTERVAL_S (10 * 60)  // wake up and measure every 10 min
#define UPLOAD_EVERY_N_WAKES 6        // connect to Wi-Fi about once an hour (Wi-Fi costs most energy)
#define UPLOAD_WHEN_BUFFERED 24       // ...or earlier once this many readings wait
#define LOW_BATTERY_SLEEP_FACTOR 4    // below LOW_BATTERY_PCT, measure 4x less often
#define LOW_BATTERY_PCT 15
#define WIFI_TIMEOUT_MS 15000
#define HTTP_TIMEOUT_MS 10000
#define WATCHDOG_TIMEOUT_S 90         // a stuck cycle reboots the board
#define MAX_FAILS_BEFORE_RESTART 5    // consecutive failed cycles before a full restart

// ---------------------------------------------------------------- offline buffer
#define BUFFER_MAX_READINGS 2000      // ~14 days at 10 min; oldest readings are dropped first
#define UPLOAD_BATCH_SIZE 50          // readings per HTTP request (backend accepts up to 500)

// ---------------------------------------------------------------- soil calibration
// Two-point calibration: raw ADC value in DRY field soil and in SATURATED field soil,
// mapped to the volumetric water content (% VWC) of those two states. The defaults are
// typical for a capacitive v2.0 sensor at 3.3 V; run the calibration for real readings.
#define SOIL_RAW_DRY_DEFAULT 2800
#define SOIL_RAW_WET_DEFAULT 1200
#define SOIL_DRY_VWC 5.0f   // % VWC of air-dried soil (check with a gravimetric sample)
#define SOIL_WET_VWC 45.0f  // % VWC of saturated loam (check with a gravimetric sample)
#define SOIL_SAMPLES 16     // ADC readings averaged per measurement

// ---------------------------------------------------------------- time
#define NTP_SERVER_1 "pool.ntp.org"
#define NTP_SERVER_2 "time.google.com"
#define MIN_VALID_EPOCH 1700000000UL  // anything earlier means "clock not set yet"
