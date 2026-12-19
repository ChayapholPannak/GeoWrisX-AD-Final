// GeoWrisX AD — M5Stack StickS3 wristband firmware v0.1.0
//
// What it does:
//   1. Joins Wi-Fi, syncs UTC time via NTP.
//   2. Registers presence: GET /api/device-config?fw=0.1.0
//   3. Sends heartbeat every 60 s: POST /api/device-event (DEVICE_STATUS)
//   4. Polls command queue every 20 s: GET /api/device-commands
//   5. Reads GY-NEO-6M GPS on Grove PORT.A (G9/G10) and uploads GPS_BATCH
//      points in batches (store-and-forward in RAM, 50 points max).
//
// Auth headers on every request:
//   x-device-key:    GW-XXXX-XXXX
//   x-device-secret: gxs_...
// (per-device credentials from the web app — no Clerk session on the board)

#include <Arduino.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <ArduinoJson.h>
#include <M5Unified.h>
#include <TinyGPSPlus.h>
#include <time.h>
#include <sys/time.h>

#include "secrets.h"

#ifndef FW_VERSION
#define FW_VERSION "0.1.0"
#endif
#ifndef GEO_BASE_URL
#define GEO_BASE_URL "https://geowrisx-ad-final.pages.dev"
#endif

// StickS3 Grove PORT.A: black=GND, red=5V, yellow=G9, white=G10.
// UART1: GPS TX -> white (G10 = RX), GPS RX -> yellow (G9 = TX).
static const int PIN_GPS_RX = 10;
static const int PIN_GPS_TX = 9;

HardwareSerial GpsSerial(1);
TinyGPSPlus gps;

static const uint32_t HEARTBEAT_MS = 60UL * 1000;
static const uint32_t CONFIG_MS = 10UL * 60 * 1000;
static const uint32_t COMMAND_MS = 20UL * 1000;
static const uint32_t GPS_SAMPLE_MS = 15UL * 1000;
static const uint32_t GPS_FLUSH_MS = 30UL * 1000;
static const uint32_t WIFI_RETRY_MS = 10UL * 1000;
static const int GPS_BUF_MAX = 50;
static const int GPS_BATCH_MAX = 30; // keeps POST body under the 8 KiB cap

struct GpsPoint {
  double lat;
  double lng;
  float accM;
  float speedKmh;
  bool hasAcc;
  bool hasSpeed;
  time_t at;
  char ref[48];
};

GpsPoint gpsBuf[GPS_BUF_MAX];
int gpsCount = 0;
unsigned long gpsSeq = 0;
char bootId[9] = "00000000";

struct ApiResult {
  int status = -1;
  String body;
};

// ---------------------------------------------------------------- settings UI

String cfgVersion = "";
String patientName = "";
bool serverOk = false;
bool lastHeartbeatOk = false;
bool everSynced = false;
time_t lastSyncEpoch = 0;
uint32_t lastHeartbeatAt = 0;
uint32_t lastConfigAt = 0;
uint32_t lastCommandAt = 0;
uint32_t lastGpsSampleAt = 0;
uint32_t lastGpsFlushAt = 0;
uint32_t lastWifiAttemptAt = 0;
uint32_t lastNtpAttemptAt = 0;
uint32_t lastDrawAt = 0;
bool charging = false;
String lastError = "";

bool timeReady() {
  return time(nullptr) > 1700000000; // after Nov 2023
}

String isoUtc(time_t t) {
  struct tm tm;
  gmtime_r(&t, &tm);
  char buf[24];
  strftime(buf, sizeof(buf), "%Y-%m-%dT%H:%M:%SZ", &tm);
  return String(buf);
}

// ------------------------------------------------------------------ transport

ApiResult apiCall(const char* method, const String& path, const String& payload = "") {
  ApiResult result;
  if (WiFi.status() != WL_CONNECTED) return result;

  WiFiClientSecure client;
  // Prototype: TLS is encrypted but the certificate chain is not pinned.
  // Before real deployment, pin the Cloudflare root CA with client.setCACert().
  client.setInsecure();

  HTTPClient http;
  http.setConnectTimeout(8000);
  http.setTimeout(12000);
  String url = String(GEO_BASE_URL) + path;
  if (!http.begin(client, url)) return result;

  http.addHeader("x-device-key", DEVICE_KEY);
  http.addHeader("x-device-secret", DEVICE_SECRET);
  if (strcmp(method, "POST") == 0) {
    http.addHeader("Content-Type", "application/json");
    result.status = http.POST(payload);
  } else {
    result.status = http.GET();
  }
  if (result.status > 0) result.body = http.getString();
  http.end();
  return result;
}

// --------------------------------------------------------------- server calls

void fetchConfig() {
  ApiResult r = apiCall("GET", String("/api/device-config?fw=") + FW_VERSION);
  if (r.status != 200) {
    Serial.printf("[cfg] HTTP %d %s\n", r.status, r.status < 0 ? "(network)" : r.body.c_str());
    return;
  }
  JsonDocument doc;
  DeserializationError err = deserializeJson(doc, r.body);
  if (err) {
    Serial.printf("[cfg] bad json: %s\n", err.c_str());
    return;
  }
  cfgVersion = String((const char*)(doc["version"] | ""));
  patientName = String((const char*)(doc["device"]["patient_name"] | ""));
  serverOk = true;
  Serial.printf("[cfg] OK version=%s patient=%s\n", cfgVersion.c_str(), patientName.c_str());
}

void sendHeartbeat() {
  int battery = M5.Power.getBatteryLevel();
  if (battery < 0) battery = 0;
  if (battery > 100) battery = 100;
  charging = M5.Power.isCharging();

  JsonDocument doc;
  doc["event_type"] = "DEVICE_STATUS";
  doc["status"] = "online";
  doc["battery_percent"] = battery;
  String payload;
  serializeJson(doc, payload);

  ApiResult r = apiCall("POST", "/api/device-event", payload);
  lastHeartbeatOk = (r.status == 200 || r.status == 201);
  if (lastHeartbeatOk) {
    everSynced = true;
    serverOk = true;
    lastSyncEpoch = time(nullptr);
    Serial.printf("[hb] online · bat=%d%% chg=%d\n", battery, charging ? 1 : 0);
  } else {
    serverOk = false;
    lastError = r.status < 0 ? "network" : String("HTTP ") + r.status;
    Serial.printf("[hb] HTTP %d %s\n", r.status, r.status < 0 ? "(network)" : r.body.c_str());
  }
}

void ackCommand(const String& commandId, const char* status, const char* detail) {
  JsonDocument doc;
  doc["command_id"] = commandId;
  doc["status"] = status;
  doc["detail"] = detail;
  String payload;
  serializeJson(doc, payload);
  ApiResult r = apiCall("POST", "/api/device-commands", payload);
  Serial.printf("[cmd] ack %s -> %s · HTTP %d\n", commandId.c_str(), status, r.status);
}

void pollCommands() {
  ApiResult r = apiCall("GET", "/api/device-commands");
  if (r.status != 200) {
    if (r.status > 0) Serial.printf("[cmd] HTTP %d\n", r.status);
    return;
  }
  JsonDocument doc;
  if (deserializeJson(doc, r.body)) return;
  JsonArray commands = doc["commands"].as<JsonArray>();
  for (JsonObject cmd : commands) {
    const char* id = cmd["id"] | "";
    const char* type = cmd["command_type"] | "";
    if (!id[0]) continue;
    Serial.printf("[cmd] received %s (%s)\n", type, id);
    // Only UNLOCK_COMPARTMENT exists today and the server routes it to
    // pillboxes only, so a wristband should never see a command. If a new
    // command type arrives, fail it honestly instead of leaving it queued.
    ackCommand(String(id), "failed", "unsupported_on_wristband");
  }
}

void shiftGpsBuffer(int n) {
  if (n >= gpsCount) {
    gpsCount = 0;
    return;
  }
  for (int i = n; i < gpsCount; i++) gpsBuf[i - n] = gpsBuf[i];
  gpsCount -= n;
}

void sendGpsBatch() {
  if (gpsCount == 0) return;
  int n = gpsCount < GPS_BATCH_MAX ? gpsCount : GPS_BATCH_MAX;

  JsonDocument doc;
  doc["event_type"] = "GPS_BATCH";
  JsonArray pts = doc["points"].to<JsonArray>();
  for (int i = 0; i < n; i++) {
    const GpsPoint& p = gpsBuf[i];
    JsonObject o = pts.add<JsonObject>();
    o["lat"] = p.lat;
    o["lng"] = p.lng;
    if (p.hasAcc) o["acc_m"] = p.accM;
    if (p.hasSpeed) o["speed_kmh"] = p.speedKmh;
    o["recorded_at"] = isoUtc(p.at);
    o["client_ref"] = p.ref;
  }
  String payload;
  serializeJson(doc, payload);

  ApiResult r = apiCall("POST", "/api/device-event", payload);
  if (r.status == 200 || r.status == 201) {
    shiftGpsBuffer(n);
    serverOk = true;
    char ts[12];
    time_t now = time(nullptr);
    struct tm tm;
    gmtime_r(&now, &tm);
    strftime(ts, sizeof(ts), "%H:%M:%S", &tm);
    Serial.printf("[gps] sent %d points · %s · left=%d\n", n, ts, gpsCount);
  } else if (r.status == 400) {
    // Payload rejected as invalid — drop it so one poisoned point cannot
    // block the queue forever.
    shiftGpsBuffer(n);
    Serial.printf("[gps] HTTP 400 dropped %d points: %s\n", n, r.body.c_str());
  } else {
    Serial.printf("[gps] HTTP %d (will retry) %s\n", r.status, r.status < 0 ? "(network)" : r.body.c_str());
  }
}

// ---------------------------------------------------------------------- GPS

void sampleGps() {
  if (!gps.location.isValid() || gps.location.age() > 5000) return;
  if (!timeReady()) return; // recorded_at must be real UTC time
  if (gpsCount >= GPS_BUF_MAX) return;

  GpsPoint& p = gpsBuf[gpsCount];
  p.lat = gps.location.lat();
  p.lng = gps.location.lng();
  p.hasAcc = gps.hdop.isValid() && gps.hdop.age() < 10000 && gps.hdop.hdop() > 0;
  p.accM = p.hasAcc ? (float)gps.hdop.hdop() * 5.0f : 0.0f;
  p.hasSpeed = gps.speed.isValid() && gps.speed.age() < 10000;
  p.speedKmh = p.hasSpeed ? (float)gps.speed.kmph() : 0.0f;
  p.at = time(nullptr);
  snprintf(p.ref, sizeof(p.ref), "stk-%s-%lu", bootId, gpsSeq++);
  gpsCount++;
  Serial.printf("[gps] +1 (%d buffered) lat=%.5f lng=%.5f sats=%lu\n",
                gpsCount, p.lat, p.lng, (unsigned long)gps.satellites.value());
}

// ------------------------------------------------------------------- display

void drawUi(uint32_t nowMs) {
  if (nowMs - lastDrawAt < 500) return;
  lastDrawAt = nowMs;

  bool wifiOk = WiFi.status() == WL_CONNECTED;
  int battery = M5.Power.getBatteryLevel();

  M5.Display.fillScreen(TFT_BLACK);
  M5.Display.setTextWrap(false);
  M5.Display.setTextColor(TFT_GREEN, TFT_BLACK);
  M5.Display.setTextSize(2);
  M5.Display.setCursor(4, 6);
  M5.Display.print("GeoWrisX");

  M5.Display.setTextSize(1);
  int y = 28;
  auto line = [&](const String& text, uint16_t color) {
    M5.Display.setTextColor(color, TFT_BLACK);
    M5.Display.setCursor(4, y);
    M5.Display.print(text);
    y += 12;
  };

  line(wifiOk ? String("WiFi OK") : String("WiFi ..."), wifiOk ? TFT_GREEN : TFT_ORANGE);
  line(!wifiOk ? String("SRV --")
               : (serverOk ? String("SRV OK") : String("SRV ") + (lastError.length() ? lastError : String("..."))),
       serverOk ? TFT_GREEN : TFT_ORANGE);

  String bat = "BAT ";
  if (battery >= 0) bat += String(battery) + "%";
  else bat += "--";
  if (charging) bat += " CHG";
  line(bat, battery >= 0 && battery < 20 ? TFT_RED : TFT_WHITE);

  if (gps.location.isValid() && gps.location.age() < 5000) {
    line("GPS FIX " + String((unsigned long)gps.satellites.value()) + "sat", TFT_GREEN);
  } else {
    line("GPS no fix", TFT_ORANGE);
  }

  if (lastSyncEpoch > 0) {
    time_t bkk = lastSyncEpoch + 7 * 3600;
    struct tm tm;
    gmtime_r(&bkk, &tm);
    char ts[10];
    strftime(ts, sizeof(ts), "%H:%M:%S", &tm);
    line(String("SYNC ") + ts + " +7", TFT_WHITE);
  } else {
    line("SYNC --:--:--", TFT_ORANGE);
  }

  String key = String(DEVICE_KEY);
  line("KEY ..." + key.substring(key.length() > 9 ? key.length() - 9 : 0), TFT_CYAN);
  line("KEY1 = sync now", TFT_DARKGREY);

  M5.Display.setTextColor(TFT_GREEN, TFT_BLACK);
  M5.Display.setTextSize(1);
  M5.Display.setCursor(4, M5.Display.height() - 12);
  M5.Display.printf("fw %s  q=%d", FW_VERSION, gpsCount);
}

// --------------------------------------------------------------------- setup

void setup() {
  Serial.begin(115200);
  delay(300);

  auto cfg = M5.config();
  M5.begin(cfg);
  M5.Display.setBrightness(70);
  M5.Display.fillScreen(TFT_BLACK);
  M5.Display.setTextColor(TFT_GREEN, TFT_BLACK);
  M5.Display.setTextSize(2);
  M5.Display.setCursor(18, 70);
  M5.Display.print("GeoWrisX");
  M5.Display.setTextSize(1);
  M5.Display.setCursor(36, 100);
  M5.Display.print("wristband fw " FW_VERSION);

  uint32_t rnd = esp_random();
  snprintf(bootId, sizeof(bootId), "%08lx", (unsigned long)rnd);
  Serial.printf("\n[ boot ] GeoWrisX StickS3 fw %s · %s · base=%s\n",
                FW_VERSION, bootId, GEO_BASE_URL);
  if (String(DEVICE_KEY) == "GW-XXXX-XXXX" || String(DEVICE_SECRET) == "gxs_replace_me") {
    Serial.println("[warn] secrets.h still has placeholder values");
  }

  GpsSerial.setRxBufferSize(4096);
  GpsSerial.begin(9600, SERIAL_8N1, PIN_GPS_RX, PIN_GPS_TX);

  WiFi.mode(WIFI_STA);
  WiFi.setHostname("geowrisx-stick");
  WiFi.setAutoReconnect(true);
  WiFi.begin(WIFI_SSID, WIFI_PASS);
  lastWifiAttemptAt = millis();
  Serial.printf("[wifi] connecting to %s\n", WIFI_SSID);
}

void loop() {
  M5.update();
  while (GpsSerial.available() > 0) gps.encode(GpsSerial.read());

  uint32_t nowMs = millis();

  if (WiFi.status() == WL_CONNECTED) {
    if (!timeReady()) {
      if (nowMs - lastNtpAttemptAt >= 30000) {
        configTime(0, 0, "pool.ntp.org", "time.google.com", "time.apple.com");
        lastNtpAttemptAt = nowMs;
        Serial.println("[ntp] sync requested");
      }
    }

    if (!everSynced || nowMs - lastConfigAt >= CONFIG_MS) {
      fetchConfig();
      lastConfigAt = nowMs;
    }
    if (!everSynced || nowMs - lastHeartbeatAt >= HEARTBEAT_MS) {
      sendHeartbeat();
      lastHeartbeatAt = nowMs;
    }
    if (nowMs - lastCommandAt >= COMMAND_MS) {
      pollCommands();
      lastCommandAt = nowMs;
    }
    if (gpsCount > 0 && (nowMs - lastGpsFlushAt >= GPS_FLUSH_MS || gpsCount >= GPS_BATCH_MAX)) {
      sendGpsBatch();
      lastGpsFlushAt = nowMs;
    }
  } else if (nowMs - lastWifiAttemptAt >= WIFI_RETRY_MS) {
    lastWifiAttemptAt = nowMs;
    Serial.println("[wifi] retry");
    WiFi.disconnect();
    WiFi.begin(WIFI_SSID, WIFI_PASS);
  }

  if (nowMs - lastGpsSampleAt >= GPS_SAMPLE_MS) {
    lastGpsSampleAt = nowMs;
    sampleGps();
  }

  if (M5.BtnA.wasClicked() && WiFi.status() == WL_CONNECTED) {
    Serial.println("[btn] manual sync");
    fetchConfig();
    lastConfigAt = nowMs;
    sendHeartbeat();
    lastHeartbeatAt = nowMs;
    pollCommands();
    lastCommandAt = nowMs;
  }

  drawUi(nowMs);
  delay(5);
}
