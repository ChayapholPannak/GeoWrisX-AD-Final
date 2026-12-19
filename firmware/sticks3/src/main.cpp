// GeoWrisX AD — M5Stack StickS3 wristband firmware v0.2.0
//
// What it does:
//   1. Loads Wi-Fi + device credentials from NVS, or falls back to secrets.h.
//   2. Easy setup without editing code:
//      - SoftAP portal: SSID "GeoWrisX-Setup" -> http://192.168.4.1
//        (open with any phone/laptop; hold KEY2 3 s to re-open later)
//      - USB serial: "GEO_CONFIG {ssid,pass,key,secret}" (web app Web Serial)
//   3. Joins Wi-Fi, syncs UTC time via NTP.
//   4. Registers presence: GET /api/device-config?fw=0.2.0
//   5. Sends heartbeat every 60 s: POST /api/device-event (DEVICE_STATUS)
//   6. Polls command queue every 20 s: GET /api/device-commands
//   7. Reads GY-NEO-6M GPS on Grove PORT.A (G9/G10) and uploads GPS_BATCH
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
#include <WebServer.h>
#include <DNSServer.h>
#include <Preferences.h>
#include <ArduinoJson.h>
#include <M5Unified.h>
#include <TinyGPSPlus.h>
#include <time.h>
#include <sys/time.h>

#if __has_include("secrets.h")
#include "secrets.h"
#endif
#ifndef WIFI_SSID
#define WIFI_SSID ""
#endif
#ifndef WIFI_PASS
#define WIFI_PASS ""
#endif
#ifndef DEVICE_KEY
#define DEVICE_KEY ""
#endif
#ifndef DEVICE_SECRET
#define DEVICE_SECRET ""
#endif

#ifndef FW_VERSION
#define FW_VERSION "0.2.0"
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

// Runtime credentials: NVS (portal / USB) overrides secrets.h defaults.
struct DeviceConfig {
  String ssid;
  String pass;
  String key;
  String secret;
};
DeviceConfig config;
Preferences prefs;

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

// ------------------------------------------------------- runtime configuration

bool validKey(const String& k) {
  return k.length() == 12 && k.startsWith("GW-") && k.charAt(7) == '-';
}

bool validSecret(const String& s) {
  return s.startsWith("gxs_") && s.length() >= 20 && s != "gxs_replace_me";
}

bool configValid() {
  return config.ssid.length() > 0 && validKey(config.key) && validSecret(config.secret);
}

void loadConfig() {
  prefs.begin("geowrisx", true);
  config.ssid = prefs.getString("ssid", WIFI_SSID);
  config.pass = prefs.getString("pass", WIFI_PASS);
  config.key = prefs.getString("key", DEVICE_KEY);
  config.secret = prefs.getString("secret", DEVICE_SECRET);
  prefs.end();
}

void saveConfig(const String& ssid, const String& pass, const String& key, const String& secret) {
  prefs.begin("geowrisx", false);
  prefs.putString("ssid", ssid);
  prefs.putString("pass", pass);
  prefs.putString("key", key);
  prefs.putString("secret", secret);
  prefs.end();
  config.ssid = ssid;
  config.pass = pass;
  config.key = key;
  config.secret = secret;
}

// Setup code copied from the web app: "GW-XXXX-XXXX:gxs_..."
bool parseSetupCode(String code, String& key, String& secret) {
  code.trim();
  int idx = code.indexOf(':');
  if (idx < 0) {
    int nl = code.indexOf('\n');
    if (nl > 0) {
      key = code.substring(0, nl);
      secret = code.substring(nl + 1);
    } else {
      return false;
    }
  } else {
    key = code.substring(0, idx);
    secret = code.substring(idx + 1);
  }
  key.trim();
  key.toUpperCase();
  secret.trim();
  return validKey(key) && validSecret(secret);
}

// ------------------------------------------------------ SoftAP setup portal

static WebServer portalServer(80);
static DNSServer portalDns;

static const char PORTAL_HTML[] PROGMEM = R"HTML(<!doctype html>
<html lang="th"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>ตั้งค่า GeoWrisX StickS3</title>
<style>
body{margin:0;font-family:system-ui,-apple-system,"Segoe UI",sans-serif;background:#0f172a;color:#e2e8f0;padding:18px}
.wrap{max-width:440px;margin:0 auto}
h1{font-size:20px;margin:0 0 4px;color:#34d399}
p{font-size:15px;line-height:1.55;color:#cbd5e1;margin:6px 0}
.card{background:#1e293b;border:1px solid #334155;border-radius:16px;padding:16px;margin-top:14px}
label{display:block;font-size:14px;font-weight:600;margin:12px 0 5px;color:#e2e8f0}
input,textarea{width:100%;box-sizing:border-box;font-size:16px;padding:12px;border-radius:10px;border:1px solid #475569;background:#0f172a;color:#f8fafc}
textarea{min-height:76px;font-family:ui-monospace,Consolas,monospace;font-size:14px;word-break:break-all}
button{width:100%;margin-top:16px;min-height:48px;font-size:17px;font-weight:700;border:0;border-radius:12px;background:#10b981;color:#052e16}
ol{padding-left:20px;font-size:14px;line-height:1.7;color:#cbd5e1;margin:10px 0 0}
code{background:#0f172a;padding:1px 5px;border-radius:5px;color:#67e8f9;font-size:13px}
.hint{font-size:13px;color:#94a3b8;margin-top:5px}
</style></head><body><div class="wrap">
<h1>GeoWrisX StickS3</h1>
<p>ตั้งค่าอุปกรณ์ผ่าน Wi-Fi หน้านี้ — ไม่ต้องแก้โค้ดหรือใช้คอม</p>
<form method="POST" action="/save" class="card">
<label>ชื่อ Wi-Fi บ้าน (2.4 GHz)</label>
<input name="ssid" required maxlength="32" autocapitalize="off" autocorrect="off" placeholder="เช่น true_home2G_xxxx">
<label>รหัสผ่าน Wi-Fi</label>
<input name="pass" type="password" maxlength="64" placeholder="รหัสผ่าน Wi-Fi">
<label>โค้ดเชื่อมต่อจากเว็บ GeoWrisX</label>
<textarea name="code" required placeholder="GW-XXXX-XXXX:gxs_..." autocapitalize="off" autocorrect="off" spellcheck="false"></textarea>
<div class="hint">คัดลอกจากเว็บ: ตั้งค่า › อุปกรณ์และรหัสเชื่อมต่อ › เชื่อมต่อง่าย › คัดลอกโค้ดเชื่อมต่อ</div>
<button type="submit">บันทึกและเชื่อมต่อ</button>
</form>
<div class="card"><b>วิธีใช้</b>
<ol><li>มือถือ/โน้ตบุ๊คต่อ Wi-Fi ชื่อ <code>GeoWrisX-Setup</code></li>
<li>เปิด <code>192.168.4.1</code> (บางเครื่องเด้งหน้านี้เอง)</li>
<li>กรอก Wi-Fi บ้าน + วางโค้ดเชื่อมต่อ แล้วกดบันทึก</li>
<li>อุปกรณ์จะรีสตาร์ทและขึ้นออนไลน์บนเว็บ GeoWrisX</li></ol>
</div></div></body></html>)HTML";

static const char PORTAL_MSG_STYLE[] PROGMEM = R"HTML(<!doctype html><html lang="th"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>GeoWrisX StickS3</title><style>body{font-family:system-ui,sans-serif;background:#0f172a;color:#e2e8f0;padding:24px;line-height:1.6}h1{font-size:20px;color:%COLOR%}a{color:#34d399}</style></head><body><h1>%TITLE%</h1><p>%BODY%</p><p><a href="/">กลับไปกรอกใหม่</a></p></body></html>)HTML";

void sendPortalMessage(const String& title, const String& body, const char* color) {
  String page = FPSTR(PORTAL_MSG_STYLE);
  page.replace("%TITLE%", title);
  page.replace("%BODY%", body);
  page.replace("%COLOR%", color);
  portalServer.send(200, "text/html; charset=utf-8", page);
}

void handlePortalRoot() {
  portalServer.send_P(200, "text/html; charset=utf-8", PORTAL_HTML);
}

void handlePortalSave() {
  String ssid = portalServer.arg("ssid");
  String pass = portalServer.arg("pass");
  String code = portalServer.arg("code");
  String key, secret;
  ssid.trim();
  if (ssid.length() == 0) {
    sendPortalMessage("ข้อมูลไม่ครบ", "กรุณากรอกชื่อ Wi-Fi บ้าน", "#f87171");
    return;
  }
  if (!parseSetupCode(code, key, secret)) {
    sendPortalMessage("โค้ดเชื่อมต่อไม่ถูกต้อง", "โค้ดต้องเป็นรูปแบบ GW-XXXX-XXXX:gxs_... คัดลอกทั้งชุดจากหน้าเว็บ GeoWrisX อีกครั้ง", "#f87171");
    return;
  }
  saveConfig(ssid, pass, key, secret);
  Serial.println("[portal] config saved, restarting");
  sendPortalMessage("บันทึกแล้ว", "อุปกรณ์กำลังเชื่อมต่อ Wi-Fi และรีสตาร์ท ตรวจสอบสถานะออนไลน์ได้ในเว็บ GeoWrisX", "#34d399");
  delay(1200);
  ESP.restart();
}

void pollSerial();

void startPortal() {
  Serial.println("[portal] SoftAP=GeoWrisX-Setup url=http://192.168.4.1");
  WiFi.disconnect(true);
  WiFi.mode(WIFI_AP);
  WiFi.softAP("GeoWrisX-Setup");
  portalDns.start(53, "*", WiFi.softAPIP());
  portalServer.on("/", HTTP_GET, handlePortalRoot);
  portalServer.on("/save", HTTP_POST, handlePortalSave);
  portalServer.onNotFound([]() {
    portalServer.sendHeader("Location", "http://192.168.4.1/", true);
    portalServer.send(302, "text/plain", "");
  });
  portalServer.begin();

  M5.Display.fillScreen(TFT_BLACK);
  M5.Display.setTextWrap(false);
  M5.Display.setTextColor(TFT_GREEN, TFT_BLACK);
  M5.Display.setTextSize(2);
  M5.Display.setCursor(4, 8);
  M5.Display.print("SETUP");
  M5.Display.setTextSize(1);
  M5.Display.setTextColor(TFT_CYAN, TFT_BLACK);
  int y = 40;
  auto l = [&](const String& t, uint16_t c) {
    M5.Display.setTextColor(c, TFT_BLACK);
    M5.Display.setCursor(4, y);
    M5.Display.print(t);
    y += 14;
  };
  l("AP: GeoWrisX-Setup", TFT_WHITE);
  l("URL: 192.168.4.1", TFT_WHITE);
  l("WiFi + setup code", TFT_ORANGE);
  l("from web app", TFT_ORANGE);
  l("USB: web Serial", TFT_DARKGREY);
  l("Hold KEY1 5s: reboot", TFT_DARKGREY);

  uint32_t startAt = millis();
  while (true) {
    portalDns.processNextRequest();
    portalServer.handleClient();
    pollSerial();
    M5.update();
    if (M5.BtnA.pressedFor(5000) || millis() - startAt > 10UL * 60 * 1000) {
      delay(80);
      ESP.restart();
    }
    delay(2);
  }
}

// ------------------------------------------------ USB serial provisioning
// Web app (Chrome/Edge Web Serial) writes one JSON line at 115200:
//   GEO_CONFIG {"ssid":"..","pass":"..","key":"GW-XXXX-XXXX","secret":"gxs_.."}
// Replies: GEO_CONFIG_OK | GEO_CONFIG_ERR <reason>. Also GEO_INFO, GEO_PORTAL.

String serialLine = "";

void handleSerialLine(String line) {
  line.trim();
  if (!line.startsWith("GEO_")) return;
  if (line.startsWith("GEO_INFO")) {
    Serial.printf("GEO_INFO {\"fw\":\"%s\",\"configured\":%s,\"key\":\"%s\"}\n",
                  FW_VERSION, configValid() ? "true" : "false",
                  configValid() ? config.key.c_str() : "");
    return;
  }
  if (line.startsWith("GEO_PORTAL")) {
    Serial.println("GEO_PORTAL_OK");
    delay(120);
    startPortal();
    return;
  }
  if (line.startsWith("GEO_CONFIG")) {
    String json = line.substring(10);
    json.trim();
    JsonDocument doc;
    if (deserializeJson(doc, json)) {
      Serial.println("GEO_CONFIG_ERR bad_json");
      return;
    }
    String ssid = String((const char*)(doc["ssid"] | ""));
    String pass = String((const char*)(doc["pass"] | ""));
    String key = String((const char*)(doc["key"] | ""));
    String secret = String((const char*)(doc["secret"] | ""));
    ssid.trim();
    key.trim();
    key.toUpperCase();
    secret.trim();
    if (ssid.length() == 0) { Serial.println("GEO_CONFIG_ERR missing_ssid"); return; }
    if (!validKey(key)) { Serial.println("GEO_CONFIG_ERR bad_key"); return; }
    if (!validSecret(secret)) { Serial.println("GEO_CONFIG_ERR bad_secret"); return; }
    saveConfig(ssid, pass, key, secret);
    Serial.println("GEO_CONFIG_OK");
    delay(350);
    ESP.restart();
  }
}

void pollSerial() {
  while (Serial.available() > 0) {
    char c = (char)Serial.read();
    if (c == '\n') {
      String line = serialLine;
      serialLine = "";
      handleSerialLine(line);
    } else if (c != '\r' && serialLine.length() < 1100) {
      serialLine += c;
    }
  }
}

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

  http.addHeader("x-device-key", config.key.c_str());
  http.addHeader("x-device-secret", config.secret.c_str());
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

  String key = config.key;
  line("KEY ..." + key.substring(key.length() > 9 ? key.length() - 9 : 0), TFT_CYAN);
  line("KEY1=sync KEY2=setup", TFT_DARKGREY);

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

  loadConfig();
  if (!configValid()) {
    Serial.println("[setup] no credentials yet — starting SoftAP portal");
    startPortal();
    return;
  }

  uint32_t rnd = esp_random();
  snprintf(bootId, sizeof(bootId), "%08lx", (unsigned long)rnd);
  Serial.printf("\n[ boot ] GeoWrisX StickS3 fw %s · %s · base=%s\n",
                FW_VERSION, bootId, GEO_BASE_URL);

  GpsSerial.setRxBufferSize(4096);
  GpsSerial.begin(9600, SERIAL_8N1, PIN_GPS_RX, PIN_GPS_TX);

  WiFi.mode(WIFI_STA);
  WiFi.setHostname("geowrisx-stick");
  WiFi.setAutoReconnect(true);
  WiFi.begin(config.ssid.c_str(), config.pass.c_str());
  lastWifiAttemptAt = millis();
  Serial.printf("[wifi] connecting to %s\n", config.ssid.c_str());
}

void loop() {
  M5.update();
  pollSerial();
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
    WiFi.begin(config.ssid.c_str(), config.pass.c_str());
  }

  if (M5.BtnB.pressedFor(3000)) {
    while (M5.BtnB.isPressed()) {
      M5.update();
      delay(10);
    }
    Serial.println("[btn] opening setup portal");
    startPortal();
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
