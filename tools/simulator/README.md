# tools/simulator — fake ESP32 detector (Phase 4)

A small Python script that behaves like a field detector: every few seconds it builds a
reading and POSTs it to `POST /api/ingest`, using exactly the same JSON payload as the
ESP32 firmware (see `docs/data-format.md` → "Ingest payload").

All readings it sends are marked as demo data.
