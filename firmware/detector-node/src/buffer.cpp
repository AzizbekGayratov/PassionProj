#include "buffer.h"

#include <ArduinoJson.h>
#include <LittleFS.h>

#include "config.h"

static const char *BUFFER_FILE = "/readings.jsonl";
static const char *TEMP_FILE = "/readings.tmp";

static void toJson(const Reading &r, JsonDocument &doc) {
  doc["t"] = r.epoch;
  doc["tv"] = r.timeValid;
  doc["b"] = r.bootId;
  doc["sm"] = r.soilMoisture;
  doc["st"] = r.soilTemp;
  doc["at"] = r.airTemp;
  doc["h"] = r.humidity;
  doc["bat"] = r.batteryPct;
  doc["rssi"] = r.rssi;
}

static bool fromJson(const String &line, Reading &r) {
  JsonDocument doc;
  if (deserializeJson(doc, line)) return false;
  r.epoch = doc["t"];
  r.timeValid = doc["tv"];
  r.bootId = doc["b"];
  r.soilMoisture = doc["sm"];
  r.soilTemp = doc["st"];
  r.airTemp = doc["at"];
  r.humidity = doc["h"];
  r.batteryPct = doc["bat"];
  r.rssi = doc["rssi"];
  return true;
}

// Copies the buffer into a new file, keeping only lines that `keep` accepts (and changing
// them if it wants), then swaps the files. Used for dropping and for fixing times.
template <typename Fn>
static bool rewrite(Fn keep) {
  File in = LittleFS.open(BUFFER_FILE, "r");
  if (!in) return true;  // nothing buffered
  File out = LittleFS.open(TEMP_FILE, "w");
  if (!out) return false;
  size_t index = 0;
  while (in.available()) {
    String line = in.readStringUntil('\n');
    Reading r;
    if (line.length() == 0 || !fromJson(line, r)) continue;  // skip a damaged line
    if (keep(index++, r)) {
      JsonDocument doc;
      toJson(r, doc);
      serializeJson(doc, out);
      out.print('\n');
    }
  }
  in.close();
  out.close();
  LittleFS.remove(BUFFER_FILE);
  return LittleFS.rename(TEMP_FILE, BUFFER_FILE);
}

bool bufferBegin() { return LittleFS.begin(true); }  // true = format on first use

size_t bufferCount() {
  File in = LittleFS.open(BUFFER_FILE, "r");
  if (!in) return 0;
  size_t lines = 0;
  while (in.available()) {
    if (in.read() == '\n') lines++;
  }
  return lines;
}

bool bufferAppend(const Reading &r) {
  size_t count = bufferCount();
  if (count >= BUFFER_MAX_READINGS) bufferDropOldest(count - BUFFER_MAX_READINGS + 1);  // full: oldest go first
  File out = LittleFS.open(BUFFER_FILE, "a");
  if (!out) return false;
  JsonDocument doc;
  toJson(r, doc);
  serializeJson(doc, out);
  out.print('\n');
  out.close();
  return true;
}

size_t bufferPeek(Reading *out, size_t max) {
  File in = LittleFS.open(BUFFER_FILE, "r");
  if (!in) return 0;
  size_t n = 0;
  while (in.available() && n < max) {
    String line = in.readStringUntil('\n');
    if (line.length() > 0 && fromJson(line, out[n])) n++;
  }
  return n;
}

bool bufferDropOldest(size_t n) {
  return rewrite([n](size_t index, Reading &) { return index >= n; });
}

size_t bufferFixTimes(uint32_t currentBootId, int64_t offsetSeconds) {
  size_t removed = 0;
  rewrite([&](size_t, Reading &r) {
    if (r.timeValid) return true;
    if (r.bootId != currentBootId) {  // the RTC was reset since: its time can't be recovered
      removed++;
      return false;
    }
    r.epoch = (uint32_t)((int64_t)r.epoch + offsetSeconds);
    r.timeValid = true;
    return true;
  });
  return removed;
}
