// Reading the physical sensors.
#pragma once

#include "logic.h"

struct SoilCalibration {
  int rawDry;
  int rawWet;
  bool fromDevice;  // false = still using the defaults from config.h
};

void sensorsBegin();
SoilCalibration loadCalibration();
void saveCalibration(const SoilCalibration &cal);

// Averaged raw ADC value of the soil sensor (powers it on and off).
float readSoilRaw();

// Fills every sensor value of `out` (not the time/rssi). Returns false if a sensor failed.
bool measure(Reading &out, const SoilCalibration &cal);

uint8_t readBatteryPercent();
