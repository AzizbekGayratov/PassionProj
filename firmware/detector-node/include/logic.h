// Pure calculations with no hardware access, so they are easy to read, explain and test.
#pragma once

#include <math.h>
#include <stdint.h>
#include <stdio.h>
#include <time.h>

// One measurement, as stored in the offline buffer.
struct Reading {
  uint32_t epoch;      // seconds since 1970 (UTC); see timeValid
  bool timeValid;      // false if the clock wasn't set yet when measured (fixed up later)
  uint32_t bootId;     // which power-up this reading belongs to (for fixing up the time)
  float soilMoisture;  // % VWC
  float soilTemp;      // °C
  float airTemp;       // °C
  float humidity;      // % RH
  uint8_t batteryPct;  // %
  int16_t rssi;        // dBm of the last Wi-Fi connection
};

static inline float clampf(float v, float lo, float hi) { return v < lo ? lo : (v > hi ? hi : v); }

// Raw ADC → % VWC with the two-point calibration (a capacitive sensor reads LOWER when wet).
static inline float soilMoistureFromRaw(float raw, int rawDry, int rawWet, float dryVwc, float wetVwc) {
  if (rawDry == rawWet) return NAN;
  float fraction = (rawDry - raw) / (float)(rawDry - rawWet);  // 0 = dry point, 1 = wet point
  return clampf(dryVwc + fraction * (wetVwc - dryVwc), 0.0f, 60.0f);
}

// Li-ion cell voltage → approximate charge %, from a typical 18650 discharge curve.
static inline uint8_t batteryPercentFromVolts(float volts) {
  static const float V[] = {3.30f, 3.40f, 3.50f, 3.60f, 3.70f, 3.80f, 3.90f, 4.00f, 4.10f, 4.20f};
  static const float P[] = {0, 5, 10, 20, 35, 50, 65, 80, 90, 100};
  if (volts <= V[0]) return 0;
  if (volts >= V[9]) return 100;
  for (int i = 1; i < 10; i++) {
    if (volts <= V[i]) return (uint8_t)lroundf(P[i - 1] + (volts - V[i - 1]) / (V[i] - V[i - 1]) * (P[i] - P[i - 1]));
  }
  return 100;
}

// The backend's accepted ranges (backend/app/schemas.py). Out-of-range values mean a
// faulty sensor, so the reading is not stored rather than sent and rejected later.
static inline bool readingLooksValid(const Reading &r) {
  return !isnan(r.soilMoisture) && r.soilMoisture >= 0 && r.soilMoisture <= 100 &&  //
         !isnan(r.soilTemp) && r.soilTemp >= -40 && r.soilTemp <= 85 &&              //
         !isnan(r.airTemp) && r.airTemp >= -40 && r.airTemp <= 85 &&                 //
         !isnan(r.humidity) && r.humidity >= 0 && r.humidity <= 100;
}

// 2026-07-14T06:00:00Z — the timestamp format used everywhere in the project.
static inline void isoUtc(uint32_t epoch, char *out, size_t size) {
  time_t t = (time_t)epoch;
  struct tm tmUtc;
  gmtime_r(&t, &tmUtc);
  strftime(out, size, "%Y-%m-%dT%H:%M:%SZ", &tmUtc);
}
