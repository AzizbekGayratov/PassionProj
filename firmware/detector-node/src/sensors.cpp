#include "sensors.h"

#include <Adafruit_SHT31.h>
#include <Arduino.h>
#include <DallasTemperature.h>
#include <OneWire.h>
#include <Preferences.h>
#include <Wire.h>

#include "config.h"

static OneWire oneWire(PIN_ONE_WIRE);
static DallasTemperature soilThermometer(&oneWire);
static Adafruit_SHT31 airSensor;
static bool airSensorOk = false;

void sensorsBegin() {
  pinMode(PIN_SOIL_POWER, OUTPUT);
  digitalWrite(PIN_SOIL_POWER, LOW);
  analogReadResolution(12);
  analogSetPinAttenuation(PIN_SOIL_ANALOG, ADC_11db);     // full 0–3.3 V range
  analogSetPinAttenuation(PIN_BATTERY_ANALOG, ADC_11db);
  soilThermometer.begin();
  Wire.begin(PIN_I2C_SDA, PIN_I2C_SCL);
  airSensorOk = airSensor.begin(SHT31_ADDRESS);
}

// ---------------------------------------------------------------- calibration (kept in flash, survives power loss)

SoilCalibration loadCalibration() {
  Preferences prefs;
  prefs.begin("soil", true);
  SoilCalibration cal{prefs.getInt("dry", SOIL_RAW_DRY_DEFAULT), prefs.getInt("wet", SOIL_RAW_WET_DEFAULT), prefs.isKey("dry")};
  prefs.end();
  return cal;
}

void saveCalibration(const SoilCalibration &cal) {
  Preferences prefs;
  prefs.begin("soil", false);
  prefs.putInt("dry", cal.rawDry);
  prefs.putInt("wet", cal.rawWet);
  prefs.end();
}

// ---------------------------------------------------------------- measurements

float readSoilRaw() {
  digitalWrite(PIN_SOIL_POWER, HIGH);
  delay(500);  // let the sensor's oscillator settle
  long sum = 0;
  for (int i = 0; i < SOIL_SAMPLES; i++) {
    sum += analogRead(PIN_SOIL_ANALOG);
    delay(10);
  }
  digitalWrite(PIN_SOIL_POWER, LOW);
  return sum / (float)SOIL_SAMPLES;
}

uint8_t readBatteryPercent() {
  uint32_t mv = 0;
  for (int i = 0; i < 8; i++) mv += analogReadMilliVolts(PIN_BATTERY_ANALOG);
  float cellVolts = (mv / 8.0f) * 2.0f / 1000.0f;  // the divider halves the cell voltage
  return batteryPercentFromVolts(cellVolts);
}

bool measure(Reading &out, const SoilCalibration &cal) {
  out.soilMoisture = soilMoistureFromRaw(readSoilRaw(), cal.rawDry, cal.rawWet, SOIL_DRY_VWC, SOIL_WET_VWC);

  soilThermometer.requestTemperatures();  // blocks ~750 ms at 12-bit resolution
  float soilTemp = soilThermometer.getTempCByIndex(0);
  out.soilTemp = soilTemp == DEVICE_DISCONNECTED_C ? NAN : soilTemp;

  if (!airSensorOk) airSensorOk = airSensor.begin(SHT31_ADDRESS);  // try again, e.g. after a loose wire
  out.airTemp = airSensorOk ? airSensor.readTemperature() : NAN;
  out.humidity = airSensorOk ? airSensor.readHumidity() : NAN;

  out.batteryPct = readBatteryPercent();
  return readingLooksValid(out);
}
