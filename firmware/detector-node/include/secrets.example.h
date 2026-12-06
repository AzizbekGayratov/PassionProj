// Copy this file to include/secrets.h and fill it in. secrets.h is git-ignored.
#pragma once

#define WIFI_SSID "your-wifi-name"
#define WIFI_PASSWORD "your-wifi-password"

// Backend base URL, no trailing slash. On a LAN: "http://192.168.1.20:8000".
#define API_URL "http://192.168.1.20:8000"

// Must match INGEST_TOKEN in the backend's .env.
#define INGEST_TOKEN "change-me"

// Must exist in the backend's device list (e.g. DET-01..DET-03 in the demo data).
#define DEVICE_ID "DET-01"

// Optional, for an https:// API_URL: the server's root CA certificate (PEM). If you leave
// it out, https is refused rather than accepted without checking the certificate.
// #define API_ROOT_CA "-----BEGIN CERTIFICATE-----\n...\n-----END CERTIFICATE-----\n"
