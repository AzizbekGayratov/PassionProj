// Offline buffer: readings wait in flash (LittleFS) until they have been uploaded.
// Flash survives deep sleep AND power loss, so a flat battery doesn't lose data.
// Format: one compact JSON object per line (JSON Lines).
#pragma once

#include <stddef.h>

#include "logic.h"

bool bufferBegin();
bool bufferAppend(const Reading &r);
size_t bufferCount();

// Reads up to `max` of the oldest readings. Returns how many were read.
size_t bufferPeek(Reading *out, size_t max);

// Removes the `n` oldest readings (after they were uploaded).
bool bufferDropOldest(size_t n);

// Once the clock is set: gives readings that were measured before that (same power-up)
// their real time by adding `offsetSeconds`; readings from an earlier power-up can't be
// timed any more and are removed. Returns how many readings were removed.
size_t bufferFixTimes(uint32_t currentBootId, int64_t offsetSeconds);
