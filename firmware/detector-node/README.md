# firmware/detector-node — ESP32 firmware (Phase 5)

PlatformIO project (Arduino framework, C++). Planned state machine:

`BOOT → CALIBRATE → MEASURE → STORE → UPLOAD → SLEEP`, with `ERROR_RECOVERY` reachable
from any state.

- Readings are buffered on the device when there is no network and uploaded later.
- The upload payload is identical to the simulator's (see `docs/data-format.md`).
- Wi-Fi credentials and the API URL come from a local, git-ignored config file.
