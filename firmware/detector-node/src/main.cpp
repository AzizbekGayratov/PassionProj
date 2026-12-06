// ESP32 field detector: measures soil moisture, soil temperature, air temperature and
// humidity, keeps readings in flash, and uploads them to the backend.
//
// Every wake-up runs once through this state machine, then deep-sleeps:
//
//   BOOT ─┬─► CALIBRATE (BOOT button pressed in the first 3 s after power-up)
//         └─► MEASURE ─► STORE ─► UPLOAD (about once an hour) ─► SLEEP
//                 │                   │
//                 └──── ERROR_RECOVERY ◄┘  (failed sensor / network; restart after repeated failures)
//
// The upload payload is identical to tools/simulator/simulate.py (docs/data-format.md).

#include <Arduino.h>
#include <Preferences.h>
#include <esp_sleep.h>
#include <esp_task_wdt.h>

#include "buffer.h"
#include "config.h"
#include "sensors.h"
#include "uploader.h"

#if __has_include("secrets.h")
#include "secrets.h"
#else
#error "Copy include/secrets.example.h to include/secrets.h and fill in Wi-Fi, API_URL, INGEST_TOKEN and DEVICE_ID."
#endif

enum class State { Boot, Calibrate, Measure, Store, Upload, ErrorRecovery, Sleep };

// RTC memory survives deep sleep (but not a power loss).
RTC_DATA_ATTR static uint32_t wakeCount = 0;
RTC_DATA_ATTR static uint32_t failCount = 0;
RTC_DATA_ATTR static uint32_t bootId = 0;
RTC_DATA_ATTR static int16_t lastRssi = -127;

static Reading current;
static SoilCalibration calibration;
static bool coldBoot = false;
static bool lowBattery = false;
static const char *failure = nullptr;  // why we are in ERROR_RECOVERY

// ---------------------------------------------------------------- helpers

static void blink(int times, int ms) {
  for (int i = 0; i < times; i++) {
    digitalWrite(PIN_STATUS_LED, HIGH);
    delay(ms);
    digitalWrite(PIN_STATUS_LED, LOW);
    delay(ms);
  }
}

static bool buttonPressed() { return digitalRead(PIN_BOOT_BUTTON) == LOW; }

static void waitForButton() {
  while (!buttonPressed()) {
    esp_task_wdt_reset();
    delay(20);
  }
  delay(50);
  while (buttonPressed()) delay(20);  // wait for release
}

static void startWatchdog() {
#if ESP_ARDUINO_VERSION_MAJOR >= 3
  esp_task_wdt_config_t cfg = {.timeout_ms = WATCHDOG_TIMEOUT_S * 1000, .idle_core_mask = 0, .trigger_panic = true};
  esp_task_wdt_reconfigure(&cfg);
#else
  esp_task_wdt_init(WATCHDOG_TIMEOUT_S, true);
#endif
  esp_task_wdt_add(nullptr);  // this task: if it hangs, the board resets
}

// ---------------------------------------------------------------- states

static State doBoot() {
  coldBoot = esp_sleep_get_wakeup_cause() != ESP_SLEEP_WAKEUP_TIMER;
  if (coldBoot) {
    // A new power-up: count it in flash, so buffered readings know which power-up they belong to.
    Preferences prefs;
    prefs.begin("detector", false);
    bootId = prefs.getUInt("boots", 0) + 1;
    prefs.putUInt("boots", bootId);
    prefs.end();
    wakeCount = 0;
    failCount = 0;
  }
  wakeCount++;
  Serial.printf("\n[boot] %s, wake #%u, boot #%u, firmware %s, device %s\n", coldBoot ? "power-up" : "timer wake-up", wakeCount, bootId,
                FIRMWARE_VERSION, DEVICE_ID);

  if (!bufferBegin()) {
    failure = "flash file system";
    return State::ErrorRecovery;
  }
  sensorsBegin();
  calibration = loadCalibration();
  if (!calibration.fromDevice) Serial.println("[boot] soil sensor not calibrated yet: using default values");

  if (coldBoot) {
    // The BOOT button can't be held during reset (that starts the flasher), so we give a
    // 3-second window after power-up, with the LED blinking, to press it.
    Serial.println("[boot] press BOOT within 3 s to calibrate the soil sensor");
    for (int i = 0; i < 15; i++) {
      blink(1, 100);
      if (buttonPressed()) return State::Calibrate;
    }
  }
  return State::Measure;
}

static State doCalibrate() {
  while (buttonPressed()) delay(20);
  Serial.println("[calibrate] 1/2: put the sensor in DRY field soil (air-dried), then press BOOT");
  waitForButton();
  int rawDry = (int)readSoilRaw();
  Serial.printf("[calibrate] dry raw = %d\n", rawDry);

  Serial.println("[calibrate] 2/2: put the sensor in SATURATED field soil, then press BOOT");
  waitForButton();
  int rawWet = (int)readSoilRaw();
  Serial.printf("[calibrate] wet raw = %d\n", rawWet);

  if (rawDry - rawWet < 300) {  // too close: sensor not in soil, or wiring problem
    Serial.println("[calibrate] dry and wet are too similar; calibration NOT saved");
    blink(10, 50);
    return State::Measure;
  }
  calibration = {rawDry, rawWet, true};
  saveCalibration(calibration);
  Serial.println("[calibrate] saved");
  blink(3, 300);
  return State::Measure;
}

static State doMeasure() {
  bool ok = measure(current, calibration);
  if (!ok) {
    delay(1000);
    ok = measure(current, calibration);  // one retry: loose contacts, a first bad sample
  }
  current.epoch = (uint32_t)time(nullptr);
  current.timeValid = clockIsSet();
  current.bootId = bootId;
  current.rssi = lastRssi;
  lowBattery = current.batteryPct < LOW_BATTERY_PCT;
  Serial.printf("[measure] soil %.1f%% VWC, soil %.1f C, air %.1f C, %.0f%% RH, battery %u%%\n", current.soilMoisture, current.soilTemp,
                current.airTemp, current.humidity, current.batteryPct);
  if (!ok) {
    failure = "sensor reading out of range or missing";
    return State::ErrorRecovery;
  }
  return State::Store;
}

static State doStore() {
  if (!bufferAppend(current)) {
    failure = "could not write to flash";
    return State::ErrorRecovery;
  }
  size_t waiting = bufferCount();
  Serial.printf("[store] %u reading(s) waiting\n", (unsigned)waiting);
  bool due = coldBoot || wakeCount % UPLOAD_EVERY_N_WAKES == 0 || waiting >= UPLOAD_WHEN_BUFFERED;
  if (lowBattery) due = waiting >= BUFFER_MAX_READINGS / 2;  // save energy: Wi-Fi only when the buffer fills
  return due ? State::Upload : State::Sleep;
}

static State doUpload() {
  if (!wifiConnect()) {
    failure = "Wi-Fi not reachable (readings stay buffered)";
    wifiOff();
    return State::ErrorRecovery;
  }
  lastRssi = wifiRssi();

  int64_t jump = 0;
  if (clockSync(jump) && jump != 0) {
    size_t lost = bufferFixTimes(bootId, jump);
    Serial.printf("[upload] clock set; earlier readings re-timed (%u from an old power-up removed)\n", (unsigned)lost);
  }

  UploadResult result = uploadBuffered();
  wifiOff();
  if (result == UploadResult::Refused) {
    failure = "server refused: check INGEST_TOKEN and DEVICE_ID in secrets.h";
    return State::ErrorRecovery;
  }
  if (result == UploadResult::NoNetwork) {
    failure = "server not reachable (readings stay buffered)";
    return State::ErrorRecovery;
  }
  Serial.println("[upload] all readings delivered");
  failCount = 0;
  return State::Sleep;
}

static State doErrorRecovery() {
  failCount++;
  Serial.printf("[error] %s (failure %u of %u)\n", failure, failCount, MAX_FAILS_BEFORE_RESTART);
  blink(5, 80);
  if (failCount >= MAX_FAILS_BEFORE_RESTART) {
    Serial.println("[error] too many failures in a row: restarting");
    failCount = 0;
    delay(100);
    ESP.restart();  // a clean start often clears stuck Wi-Fi or I2C states
  }
  return State::Sleep;  // nothing is lost: readings are in flash; try again next wake-up
}

static void doSleep() {
  uint64_t seconds = MEASURE_INTERVAL_S * (lowBattery ? LOW_BATTERY_SLEEP_FACTOR : 1);
  Serial.printf("[sleep] %llu s\n", seconds);
  Serial.flush();
  esp_sleep_enable_timer_wakeup(seconds * 1000000ULL);
  esp_deep_sleep_start();
}

// ---------------------------------------------------------------- Arduino entry points

void setup() {
  Serial.begin(115200);
  pinMode(PIN_STATUS_LED, OUTPUT);
  pinMode(PIN_BOOT_BUTTON, INPUT_PULLUP);
  startWatchdog();

  State state = State::Boot;
  while (state != State::Sleep) {
    esp_task_wdt_reset();
    switch (state) {
      case State::Boot: state = doBoot(); break;
      case State::Calibrate: state = doCalibrate(); break;
      case State::Measure: state = doMeasure(); break;
      case State::Store: state = doStore(); break;
      case State::Upload: state = doUpload(); break;
      case State::ErrorRecovery: state = doErrorRecovery(); break;
      case State::Sleep: break;
    }
  }
  doSleep();
}

void loop() {
  // Never reached: every wake-up ends in deep sleep, and waking up starts setup() again.
}
