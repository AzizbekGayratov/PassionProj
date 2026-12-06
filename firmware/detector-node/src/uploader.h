// Wi-Fi, clock and sending buffered readings to POST /api/ingest.
#pragma once

#include <stdint.h>

enum class UploadResult {
  Done,       // everything buffered was delivered (or nothing to send)
  NoNetwork,  // Wi-Fi or server not reachable: readings stay buffered
  Refused,    // the server said no (wrong token, unknown device): check secrets.h
};

bool wifiConnect();     // true if connected within WIFI_TIMEOUT_MS
void wifiOff();
int16_t wifiRssi();

// Sets the clock from NTP. Returns the number of seconds the clock jumped (0 if it was
// already right), so readings measured before can be given their real time.
bool clockSync(int64_t &jumpSeconds);
bool clockIsSet();

UploadResult uploadBuffered();
