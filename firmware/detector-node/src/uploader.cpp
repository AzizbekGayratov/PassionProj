#include "uploader.h"

#include <Arduino.h>
#include <ArduinoJson.h>
#include <HTTPClient.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>

#include "buffer.h"
#include "config.h"
#include "secrets.h"

bool wifiConnect() {
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  unsigned long start = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - start < WIFI_TIMEOUT_MS) delay(200);
  return WiFi.status() == WL_CONNECTED;
}

void wifiOff() {
  WiFi.disconnect(true);
  WiFi.mode(WIFI_OFF);
}

int16_t wifiRssi() { return WiFi.status() == WL_CONNECTED ? (int16_t)WiFi.RSSI() : -127; }

bool clockIsSet() { return time(nullptr) >= (time_t)MIN_VALID_EPOCH; }

bool clockSync(int64_t &jumpSeconds) {
  time_t before = time(nullptr);
  configTime(0, 0, NTP_SERVER_1, NTP_SERVER_2);  // UTC; the app shows Tashkent time
  unsigned long start = millis();
  struct tm now;
  while (!getLocalTime(&now, 500) && millis() - start < 8000) {
  }
  time_t after = time(nullptr);
  if (after < (time_t)MIN_VALID_EPOCH) return false;
  // If the clock was not set before, it jumped from "seconds since power-up" to real time.
  jumpSeconds = before < (time_t)MIN_VALID_EPOCH ? (int64_t)after - (int64_t)before : 0;
  return true;
}

// Builds the same JSON the simulator sends (docs/data-format.md → Ingest payload).
static String buildPayload(const Reading *readings, size_t n) {
  JsonDocument doc;
  doc["device_id"] = DEVICE_ID;
  doc["firmware_version"] = FIRMWARE_VERSION;
  JsonArray list = doc["readings"].to<JsonArray>();
  char timestamp[25];
  for (size_t i = 0; i < n; i++) {
    const Reading &r = readings[i];
    isoUtc(r.epoch, timestamp, sizeof(timestamp));
    JsonObject o = list.add<JsonObject>();
    o["timestamp"] = timestamp;
    o["soil_moisture"] = roundf(r.soilMoisture * 10) / 10;
    o["soil_temp"] = roundf(r.soilTemp * 10) / 10;
    o["air_temp"] = roundf(r.airTemp * 10) / 10;
    o["humidity"] = roundf(r.humidity);
    o["battery_pct"] = r.batteryPct;
    o["rssi"] = r.rssi;
  }
  String body;
  serializeJson(doc, body);
  return body;
}

// POSTs one batch. Returns the HTTP status, or a negative number if the server wasn't reached.
static int post(const String &body) {
  String url = String(API_URL) + "/api/ingest";
  HTTPClient http;
  WiFiClient plain;
  WiFiClientSecure secure;
  bool ok;
  if (url.startsWith("https://")) {
#ifdef API_ROOT_CA
    secure.setCACert(API_ROOT_CA);
    ok = http.begin(secure, url);
#else
    Serial.println("[upload] https needs API_ROOT_CA in secrets.h; refusing to send unverified");
    return -1;
#endif
  } else {
    ok = http.begin(plain, url);
  }
  if (!ok) return -1;
  http.setTimeout(HTTP_TIMEOUT_MS);
  http.addHeader("Content-Type", "application/json");
  http.addHeader("X-Ingest-Token", INGEST_TOKEN);
  int status = http.POST(body);
  if (status > 0) Serial.printf("[upload] HTTP %d %s\n", status, http.getString().c_str());
  http.end();
  return status;
}

UploadResult uploadBuffered() {
  static Reading batch[UPLOAD_BATCH_SIZE];
  while (true) {
    size_t n = bufferPeek(batch, UPLOAD_BATCH_SIZE);
    size_t timed = 0;
    while (timed < n && batch[timed].timeValid) timed++;  // only readings with a real time can be sent
    if (timed == 0) return UploadResult::Done;

    int status = post(buildPayload(batch, timed));
    if (status >= 200 && status < 300) {
      bufferDropOldest(timed);  // delivered (the server skips any it already had)
      continue;
    }
    if (status == 401 || status == 404) return UploadResult::Refused;  // token or device id wrong: keep the data
    if (status == 422) {
      // The server rejected the data itself; resending can't help and would block the queue.
      Serial.println("[upload] batch rejected as invalid, dropping it");
      bufferDropOldest(timed);
      continue;
    }
    return UploadResult::NoNetwork;  // no answer or 5xx: try again next time
  }
}
