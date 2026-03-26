#include <Arduino.h>
#include <BLEDevice.h>
#include <BLEServer.h>
#include <BLEUtils.h>
#include <ESPmDNS.h>
#include <Preferences.h>
#include <time.h>
#include <WebServer.h>
#include <WiFi.h>

namespace Config {
constexpr char kPreferencesNamespace[] = "fish-feeder";
constexpr char kDefaultDeviceName[] = "Fish Feeder";
constexpr char kDefaultApiKey[] = "feedme";
constexpr char kApPassword[] = "poissons123";

// Broches ULN2003 (IN1..IN4).
constexpr uint8_t kIn1Pin = 14;
constexpr uint8_t kIn2Pin = 27;
constexpr uint8_t kIn3Pin = 26;
constexpr uint8_t kIn4Pin = 25;
constexpr uint8_t kRecoveryPin = 4;

constexpr long kStepsPerRevolution = 4096;  // 28BYJ-48 en demi-pas
constexpr long kDefaultFeedSteps = 2048;    // ~1/2 tour
constexpr int kDefaultSpeedSps = 700;       // demi-pas / seconde
constexpr int kMinSpeedSps = 80;
constexpr int kMaxSpeedSps = 1500;

constexpr long kMaxCommandSteps = kStepsPerRevolution * 20;
constexpr long kMaxQueueSteps = kStepsPerRevolution * 80;
constexpr uint32_t kStaConnectTimeoutMs = 15000;
constexpr uint32_t kClockServiceIntervalMs = 5000;
constexpr uint32_t kScheduleServiceIntervalMs = 2000;
constexpr uint32_t kRecoveryTimeoutMs = 6UL * 60UL * 1000UL;
constexpr uint32_t kNtpResyncIntervalMs = 10UL * 60UL * 1000UL;
constexpr uint32_t kClockLogIntervalMs = 60UL * 1000UL;
constexpr uint32_t kNtpWaitMs = 2000;
constexpr char kDefaultTimeZoneLabel[] = "Europe/Paris";
constexpr char kDefaultTimeZoneTz[] = "CET-1CEST,M3.5.0/2,M10.5.0/3";
constexpr char kNtpServer1[] = "pool.ntp.org";
constexpr char kNtpServer2[] = "time.google.com";
constexpr char kNtpServer3[] = "time.windows.com";

constexpr char kBleServiceUuid[] = "6f3c0001-1c59-4c53-98c9-0b7a0f3b1000";
constexpr char kBleDeviceInfoUuid[] = "6f3c0002-1c59-4c53-98c9-0b7a0f3b1000";
constexpr char kBleWifiSsidUuid[] = "6f3c0003-1c59-4c53-98c9-0b7a0f3b1000";
constexpr char kBleWifiPasswordUuid[] = "6f3c0004-1c59-4c53-98c9-0b7a0f3b1000";
constexpr char kBleDeviceNameUuid[] = "6f3c0005-1c59-4c53-98c9-0b7a0f3b1000";
constexpr char kBleWifiApplyUuid[] = "6f3c0006-1c59-4c53-98c9-0b7a0f3b1000";
constexpr char kBleWifiStatusUuid[] = "6f3c0007-1c59-4c53-98c9-0b7a0f3b1000";
constexpr char kBleApiKeyUuid[] = "6f3c0008-1c59-4c53-98c9-0b7a0f3b1000";
constexpr char kBleTimeZoneTzUuid[] = "6f3c0009-1c59-4c53-98c9-0b7a0f3b1000";
constexpr char kBleTimeZoneLabelUuid[] = "6f3c0010-1c59-4c53-98c9-0b7a0f3b1000";
constexpr int kMaxSchedules = 12;
}  // namespace Config

struct DeviceConfig {
  String deviceId;
  String deviceName;
  String hostname;
  String apSsid;
  String apiKey;
  String timeZoneLabel;
  String timeZoneTz;
  String wifiSsid;
  String wifiPassword;
};

struct FeedingSchedule {
  bool enabled = false;
  uint8_t hour = 0;
  uint8_t minute = 0;
  float turns = 0.0f;
  long steps = 0;
  int lastTriggeredDayOfYear = -1;
};

Preferences preferences;
WebServer server(80);
DeviceConfig deviceConfig;

const uint8_t kHalfStepSequence[8][4] = {
    {1, 0, 0, 0}, {1, 1, 0, 0}, {0, 1, 0, 0}, {0, 1, 1, 0},
    {0, 0, 1, 0}, {0, 0, 1, 1}, {0, 0, 0, 1}, {1, 0, 0, 1},
};

long pendingSteps = 0;
long totalStepsMoved = 0;
int currentStepIndex = 0;
int currentSpeedSps = Config::kDefaultSpeedSps;
uint32_t stepIntervalUs = 1000000UL / Config::kDefaultSpeedSps;
uint32_t lastStepAtUs = 0;
bool coilsEnabled = false;
bool mdnsStarted = false;
bool bleApplyRequested = false;
bool bleStarted = false;
bool bleShouldBeActive = false;
bool recoveryModeActive = false;
bool recoveryPinLatchedLow = false;
bool clockConfigured = false;
bool clockSynced = false;
uint32_t lastClockServiceAtMs = 0;
uint32_t lastClockSyncAttemptAtMs = 0;
uint32_t lastClockLogAtMs = 0;
uint32_t lastScheduleServiceAtMs = 0;
uint32_t lastBleStateServiceAtMs = 0;
uint32_t recoveryModeExpiresAtMs = 0;
int scheduleCount = 0;
FeedingSchedule schedules[Config::kMaxSchedules];

BLEServer *bleServer = nullptr;
BLEService *bleService = nullptr;
BLECharacteristic *bleDeviceInfoCharacteristic = nullptr;
BLECharacteristic *bleWifiSsidCharacteristic = nullptr;
BLECharacteristic *bleWifiPasswordCharacteristic = nullptr;
BLECharacteristic *bleDeviceNameCharacteristic = nullptr;
BLECharacteristic *bleWifiApplyCharacteristic = nullptr;
BLECharacteristic *bleWifiStatusCharacteristic = nullptr;
BLECharacteristic *bleApiKeyCharacteristic = nullptr;
BLECharacteristic *bleTimeZoneTzCharacteristic = nullptr;
BLECharacteristic *bleTimeZoneLabelCharacteristic = nullptr;

String pendingBleDeviceName;
String pendingBleWifiSsid;
String pendingBleWifiPassword;
String pendingBleApiKey;
String pendingBleTimeZoneLabel;
String pendingBleTimeZoneTz;

void startBleProvisioning();
void stopBleProvisioning();
void updateBleProvisioningState(bool verbose);
bool isRecoveryModeActive();
void serviceRecoveryMode();

String jsonString(const String &value) {
  String escaped = value;
  escaped.replace("\\", "\\\\");
  escaped.replace("\"", "\\\"");
  escaped.replace("\n", "\\n");
  escaped.replace("\r", "\\r");
  return "\"" + escaped + "\"";
}

String stringFromCharacteristic(BLECharacteristic *characteristic) {
  const std::string value = characteristic->getValue();
  return String(value.c_str());
}

String methodToString(HTTPMethod method) {
  switch (method) {
    case HTTP_GET:
      return "GET";
    case HTTP_POST:
      return "POST";
    case HTTP_PUT:
      return "PUT";
    case HTTP_PATCH:
      return "PATCH";
    case HTTP_DELETE:
      return "DELETE";
    case HTTP_OPTIONS:
      return "OPTIONS";
    default:
      return "OTHER";
  }
}

String formattedLocalTime() {
  if (!clockSynced) return "unknown";

  struct tm timeInfo;
  if (!getLocalTime(&timeInfo, 50)) {
    clockSynced = false;
    return "unknown";
  }

  char buffer[32];
  strftime(buffer, sizeof(buffer), "%Y-%m-%d %H:%M:%S", &timeInfo);
  return String(buffer);
}

String clockJson() {
  String json = "{";
  json += "\"timeSynced\":";
  json += clockSynced ? "true" : "false";
  json += ",\"localTime\":";
  json += jsonString(formattedLocalTime());
  json += ",\"timezone\":";
  json += jsonString(deviceConfig.timeZoneTz);
  json += ",\"timeZoneLabel\":";
  json += jsonString(deviceConfig.timeZoneLabel);
  json += ",\"stationConnected\":";
  json += (WiFi.status() == WL_CONNECTED) ? "true" : "false";
  json += ",\"recoveryMode\":";
  json += isRecoveryModeActive() ? "true" : "false";
  json += "}";
  return json;
}

void logRequestSummary(const char *handlerName) {
  Serial.print("[HTTP] ");
  Serial.print(formattedLocalTime());
  Serial.print(" | ");
  Serial.print(methodToString(server.method()));
  Serial.print(" ");
  Serial.print(server.uri());
  Serial.print(" -> ");
  Serial.print(handlerName);
  Serial.print(" | args=");
  Serial.print(server.args());

  for (int i = 0; i < server.args(); ++i) {
    const String key = server.argName(i);
    String value = server.arg(i);
    if (key.equalsIgnoreCase("password") || key.equalsIgnoreCase("wifiPassword")) {
      value = "***";
    } else if (key.equalsIgnoreCase("key") || key.equalsIgnoreCase("apiKey")) {
      value = "***";
    }

    Serial.print(" | ");
    Serial.print(key);
    Serial.print("=");
    Serial.print(value);
  }

  Serial.println();
}

bool syncClock(bool verbose) {
  lastClockSyncAttemptAtMs = millis();

  if (WiFi.status() != WL_CONNECTED) {
    if (verbose) Serial.println("[TIME] NTP skipped: STA not connected.");
    clockSynced = false;
    return false;
  }

  if (!clockConfigured) {
    configTzTime(deviceConfig.timeZoneTz.c_str(), Config::kNtpServer1, Config::kNtpServer2,
                 Config::kNtpServer3);
    clockConfigured = true;
  } else {
    setenv("TZ", deviceConfig.timeZoneTz.c_str(), 1);
    tzset();
  }

  struct tm timeInfo;
  const bool synced = getLocalTime(&timeInfo, Config::kNtpWaitMs);
  clockSynced = synced;

  if (verbose) {
    if (synced) {
      Serial.print("[TIME] NTP synced: ");
      Serial.println(formattedLocalTime());
    } else {
      Serial.println("[TIME] NTP sync failed.");
    }
  }

  return synced;
}

void serviceClock() {
  const uint32_t now = millis();
  if ((uint32_t)(now - lastClockServiceAtMs) < Config::kClockServiceIntervalMs) return;

  lastClockServiceAtMs = now;

  const bool needsSync =
      !clockSynced ||
      (uint32_t)(now - lastClockSyncAttemptAtMs) >= Config::kNtpResyncIntervalMs;

  if (needsSync) {
    syncClock(!clockSynced);
  }

  if (clockSynced &&
      (uint32_t)(now - lastClockLogAtMs) >= Config::kClockLogIntervalMs) {
    lastClockLogAtMs = now;
    Serial.print("[TIME] Local clock: ");
    Serial.println(formattedLocalTime());
  }
}

void sendJson(int code, const String &payload) {
  server.sendHeader("Access-Control-Allow-Origin", "*");
  server.sendHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  server.sendHeader("Access-Control-Allow-Headers", "Content-Type,X-Api-Key");
  server.send(code, "application/json", payload);
}

bool parseLongStrict(const String &input, long &outValue) {
  if (input.isEmpty()) return false;
  char *end = nullptr;
  const long parsed = strtol(input.c_str(), &end, 10);
  if (end == nullptr || *end != '\0') return false;
  outValue = parsed;
  return true;
}

bool parseFloatStrict(const String &input, float &outValue) {
  if (input.isEmpty()) return false;
  char *end = nullptr;
  const float parsed = strtof(input.c_str(), &end);
  if (end == nullptr || *end != '\0') return false;
  outValue = parsed;
  return true;
}

bool parseBoolFlag(const String &input, bool &outValue) {
  if (input == "1" || input.equalsIgnoreCase("true")) {
    outValue = true;
    return true;
  }
  if (input == "0" || input.equalsIgnoreCase("false")) {
    outValue = false;
    return true;
  }
  return false;
}

String deviceSuffix() {
  const uint64_t chipId = ESP.getEfuseMac();
  const uint32_t shortId = static_cast<uint32_t>(chipId & 0xFFFFFF);
  char buffer[7];
  snprintf(buffer, sizeof(buffer), "%06lX", static_cast<unsigned long>(shortId));
  return String(buffer);
}

void loadDeviceConfig() {
  preferences.begin(Config::kPreferencesNamespace, false);

  const String suffix = deviceSuffix();
  const String defaultHostname = "fish-feeder-" + suffix;
  const String defaultApSsid = "FishFeeder-" + suffix;

  deviceConfig.deviceId = suffix;
  deviceConfig.deviceName =
      preferences.getString("device_name", Config::kDefaultDeviceName);
  deviceConfig.hostname = preferences.getString("hostname", defaultHostname);
  deviceConfig.apSsid = preferences.getString("ap_ssid", defaultApSsid);
  deviceConfig.apiKey = preferences.getString("api_key", Config::kDefaultApiKey);
  deviceConfig.timeZoneLabel =
      preferences.getString("tz_label", Config::kDefaultTimeZoneLabel);
  deviceConfig.timeZoneTz =
      preferences.getString("tz_value", Config::kDefaultTimeZoneTz);
  deviceConfig.wifiSsid = preferences.getString("wifi_ssid", "");
  deviceConfig.wifiPassword = preferences.getString("wifi_pass", "");

  preferences.end();
}

void clearSchedules() {
  scheduleCount = 0;
  for (int i = 0; i < Config::kMaxSchedules; ++i) {
    schedules[i] = FeedingSchedule{};
  }
}

String formatScheduleTime(const FeedingSchedule &schedule) {
  char buffer[6];
  snprintf(buffer, sizeof(buffer), "%02u:%02u", schedule.hour, schedule.minute);
  return String(buffer);
}

String serializeSchedules() {
  String payload;
  for (int i = 0; i < scheduleCount; ++i) {
    if (i > 0) payload += ";";
    payload += formatScheduleTime(schedules[i]);
    payload += ",";
    payload += schedules[i].enabled ? "1" : "0";
    payload += ",";
    payload += String(schedules[i].turns, 2);
  }
  return payload;
}

bool shouldBleBeActive() {
  return isRecoveryModeActive() || deviceConfig.wifiSsid.isEmpty() ||
         WiFi.status() != WL_CONNECTED;
}

bool parseTimeString(const String &value, uint8_t &hour, uint8_t &minute) {
  if (value.length() != 5 || value.charAt(2) != ':') return false;

  const String hourPart = value.substring(0, 2);
  const String minutePart = value.substring(3, 5);
  long parsedHour = 0;
  long parsedMinute = 0;

  if (!parseLongStrict(hourPart, parsedHour) || !parseLongStrict(minutePart, parsedMinute)) {
    return false;
  }
  if (parsedHour < 0 || parsedHour > 23 || parsedMinute < 0 || parsedMinute > 59) {
    return false;
  }

  hour = static_cast<uint8_t>(parsedHour);
  minute = static_cast<uint8_t>(parsedMinute);
  return true;
}

bool parseSchedulesPayload(const String &payload, String &errorMessage) {
  clearSchedules();

  const String trimmedPayload = payload;
  if (trimmedPayload.isEmpty()) {
    return true;
  }

  int start = 0;
  while (start < trimmedPayload.length()) {
    int end = trimmedPayload.indexOf(';', start);
    if (end < 0) end = trimmedPayload.length();

    String item = trimmedPayload.substring(start, end);
    item.trim();

    if (!item.isEmpty()) {
      if (scheduleCount >= Config::kMaxSchedules) {
        errorMessage = "too many schedules";
        clearSchedules();
        return false;
      }

      const int firstComma = item.indexOf(',');
      const int secondComma = item.indexOf(',', firstComma + 1);
      if (firstComma < 0 || secondComma < 0) {
        errorMessage = "invalid schedule format";
        clearSchedules();
        return false;
      }

      const String timeValue = item.substring(0, firstComma);
      const String enabledValue = item.substring(firstComma + 1, secondComma);
      const String turnsValue = item.substring(secondComma + 1);

      FeedingSchedule schedule;
      if (!parseTimeString(timeValue, schedule.hour, schedule.minute)) {
        errorMessage = "invalid schedule time";
        clearSchedules();
        return false;
      }

      if (!parseBoolFlag(enabledValue, schedule.enabled)) {
        errorMessage = "invalid enabled flag";
        clearSchedules();
        return false;
      }

      if (!parseFloatStrict(turnsValue, schedule.turns) || schedule.turns <= 0.0f) {
        errorMessage = "invalid turns value";
        clearSchedules();
        return false;
      }

      schedule.steps = lroundf(schedule.turns * Config::kStepsPerRevolution);
      if (schedule.steps <= 0 || schedule.steps > Config::kMaxCommandSteps) {
        errorMessage = "schedule turns out of range";
        clearSchedules();
        return false;
      }

      schedule.lastTriggeredDayOfYear = -1;
      schedules[scheduleCount++] = schedule;
    }

    start = end + 1;
  }

  return true;
}

void loadSchedules() {
  preferences.begin(Config::kPreferencesNamespace, false);
  const String payload = preferences.getString("schedules", "");
  preferences.end();

  String errorMessage;
  if (!parseSchedulesPayload(payload, errorMessage)) {
    Serial.print("[SCHEDULE] Failed to load saved schedules: ");
    Serial.println(errorMessage);
    clearSchedules();
  }
}

void saveSchedules() {
  preferences.begin(Config::kPreferencesNamespace, false);
  preferences.putString("schedules", serializeSchedules());
  preferences.end();
}

String schedulesJson() {
  String json = "{";
  json += "\"count\":";
  json += String(scheduleCount);
  json += ",\"items\":[";

  for (int i = 0; i < scheduleCount; ++i) {
    if (i > 0) json += ",";
    json += "{";
    json += "\"time\":";
    json += jsonString(formatScheduleTime(schedules[i]));
    json += ",\"enabled\":";
    json += schedules[i].enabled ? "true" : "false";
    json += ",\"turns\":";
    json += String(schedules[i].turns, 2);
    json += ",\"steps\":";
    json += String(schedules[i].steps);
    json += "}";
  }

  json += "]}";
  return json;
}

void saveStringPreference(const char *key, const String &value) {
  preferences.begin(Config::kPreferencesNamespace, false);
  preferences.putString(key, value);
  preferences.end();
}

void clearWifiPreferences() {
  preferences.begin(Config::kPreferencesNamespace, false);
  preferences.remove("wifi_ssid");
  preferences.remove("wifi_pass");
  preferences.end();
}

bool isRecoveryPinAsserted() {
  return digitalRead(Config::kRecoveryPin) == LOW;
}

bool isRecoveryModeActive() {
  if (!recoveryModeActive) return false;
  const int32_t remaining = static_cast<int32_t>(recoveryModeExpiresAtMs - millis());
  return remaining > 0;
}

void setRecoveryModeActive(bool active, const char *reason = nullptr) {
  if (active) {
    recoveryModeActive = true;
    recoveryModeExpiresAtMs = millis() + Config::kRecoveryTimeoutMs;
    if (reason != nullptr) {
      Serial.print("[RECOVERY] Enabled: ");
      Serial.println(reason);
    }
    return;
  }

  if (recoveryModeActive && reason != nullptr) {
    Serial.print("[RECOVERY] Disabled: ");
    Serial.println(reason);
  }
  recoveryModeActive = false;
  recoveryModeExpiresAtMs = 0;
}

void serviceRecoveryMode() {
  const bool pinLow = isRecoveryPinAsserted();
  const bool currentlyActive = isRecoveryModeActive();

  if (pinLow) {
    if (!recoveryPinLatchedLow || !currentlyActive) {
      setRecoveryModeActive(true, "GPIO4 tied to GND.");
      updateBleProvisioningState(true);
    } else {
      recoveryModeExpiresAtMs = millis() + Config::kRecoveryTimeoutMs;
    }
  } else if (recoveryPinLatchedLow) {
    Serial.println("[RECOVERY] GPIO4 released. Timeout countdown continues.");
  }

  if (!pinLow && recoveryModeActive && !currentlyActive) {
    setRecoveryModeActive(false, "timeout reached");
    updateBleProvisioningState(true);
  }

  recoveryPinLatchedLow = pinLow;
}

bool isAuthorized() {
  if (isRecoveryModeActive()) return true;
  if (deviceConfig.apiKey.isEmpty()) return true;

  String providedKey;
  if (server.hasArg("key")) {
    providedKey = server.arg("key");
  } else if (server.hasHeader("X-Api-Key")) {
    providedKey = server.header("X-Api-Key");
  }

  return providedKey == deviceConfig.apiKey;
}

void applyStepPattern(const uint8_t pattern[4]) {
  digitalWrite(Config::kIn1Pin, pattern[0]);
  digitalWrite(Config::kIn2Pin, pattern[1]);
  digitalWrite(Config::kIn3Pin, pattern[2]);
  digitalWrite(Config::kIn4Pin, pattern[3]);
}

void disableCoils() {
  digitalWrite(Config::kIn1Pin, LOW);
  digitalWrite(Config::kIn2Pin, LOW);
  digitalWrite(Config::kIn3Pin, LOW);
  digitalWrite(Config::kIn4Pin, LOW);
  coilsEnabled = false;
}

void doOneStep(int direction) {
  currentStepIndex = (currentStepIndex + direction + 8) % 8;
  applyStepPattern(kHalfStepSequence[currentStepIndex]);
  coilsEnabled = true;
}

void setSpeedSps(int sps) {
  currentSpeedSps = sps;
  stepIntervalUs = 1000000UL / static_cast<uint32_t>(currentSpeedSps);
}

void serviceMotor() {
  if (pendingSteps == 0) {
    if (coilsEnabled) disableCoils();
    return;
  }

  const uint32_t now = micros();
  if ((uint32_t)(now - lastStepAtUs) < stepIntervalUs) return;

  lastStepAtUs = now;
  const int direction = (pendingSteps > 0) ? 1 : -1;

  doOneStep(direction);
  pendingSteps -= direction;
  totalStepsMoved++;
}

bool connectStation(bool verbose) {
  if (deviceConfig.wifiSsid.isEmpty()) return false;

  WiFi.begin(deviceConfig.wifiSsid.c_str(), deviceConfig.wifiPassword.c_str());
  const uint32_t startedAt = millis();

  while (WiFi.status() != WL_CONNECTED &&
         (millis() - startedAt) < Config::kStaConnectTimeoutMs) {
    delay(250);
    if (verbose) Serial.print('.');
  }

  if (verbose) Serial.println();
  return WiFi.status() == WL_CONNECTED;
}

void refreshMdns() {
  if (WiFi.status() == WL_CONNECTED) {
    if (mdnsStarted) {
      MDNS.end();
      mdnsStarted = false;
    }

    if (MDNS.begin(deviceConfig.hostname.c_str())) {
      MDNS.addService("http", "tcp", 80);
      mdnsStarted = true;
      Serial.print("mDNS ready: ");
      Serial.print(deviceConfig.hostname);
      Serial.println(".local");
    } else {
      Serial.println("mDNS start failed.");
    }
  } else if (mdnsStarted) {
    MDNS.end();
    mdnsStarted = false;
  }
}

void startNetworking() {
  WiFi.mode(deviceConfig.wifiSsid.isEmpty() ? WIFI_AP : WIFI_AP_STA);
  const bool apStarted =
      WiFi.softAP(deviceConfig.apSsid.c_str(), Config::kApPassword);

  Serial.print("AP started: ");
  Serial.println(apStarted ? "yes" : "no");
  Serial.print("AP SSID: ");
  Serial.println(deviceConfig.apSsid);
  Serial.print("AP IP: ");
  Serial.println(WiFi.softAPIP());

  if (!deviceConfig.wifiSsid.isEmpty()) {
    Serial.print("Connecting to Wi-Fi: ");
    Serial.println(deviceConfig.wifiSsid);
    const bool staConnected = connectStation(true);
    Serial.print("STA connected: ");
    Serial.println(staConnected ? "yes" : "no");
    if (staConnected) {
      Serial.print("STA IP: ");
      Serial.println(WiFi.localIP());
    }
  }

  refreshMdns();
  syncClock(true);
}

String statusJson() {
  String json = "{";
  json += "\"deviceId\":";
  json += jsonString(deviceConfig.deviceId);
  json += ",\"deviceName\":";
  json += jsonString(deviceConfig.deviceName);
  json += ",\"hostname\":";
  json += jsonString(deviceConfig.hostname);
  json += ",\"apSsid\":";
  json += jsonString(deviceConfig.apSsid);
  json += ",\"busy\":";
  json += (pendingSteps != 0) ? "true" : "false";
  json += ",\"pendingSteps\":";
  json += String(pendingSteps);
  json += ",\"speedSps\":";
  json += String(currentSpeedSps);
  json += ",\"stepsPerRevolution\":";
  json += String(Config::kStepsPerRevolution);
  json += ",\"totalStepsMoved\":";
  json += String(totalStepsMoved);
  json += ",\"stationConnected\":";
  json += (WiFi.status() == WL_CONNECTED) ? "true" : "false";
  json += ",\"apIp\":";
  json += jsonString(WiFi.softAPIP().toString());
  json += ",\"staIp\":";
  json += jsonString(WiFi.localIP().toString());
  json += ",\"timeSynced\":";
  json += clockSynced ? "true" : "false";
  json += ",\"localTime\":";
  json += jsonString(formattedLocalTime());
  json += ",\"timeZoneLabel\":";
  json += jsonString(deviceConfig.timeZoneLabel);
  json += ",\"timeZoneTz\":";
  json += jsonString(deviceConfig.timeZoneTz);
  json += ",\"recoveryMode\":";
  json += isRecoveryModeActive() ? "true" : "false";
  json += ",\"scheduleCount\":";
  json += String(scheduleCount);
  json += "}";
  return json;
}

String deviceJson() {
  String json = "{";
  json += "\"deviceId\":";
  json += jsonString(deviceConfig.deviceId);
  json += ",\"deviceName\":";
  json += jsonString(deviceConfig.deviceName);
  json += ",\"hostname\":";
  json += jsonString(deviceConfig.hostname);
  json += ",\"apSsid\":";
  json += jsonString(deviceConfig.apSsid);
  json += ",\"apiKey\":";
  json += jsonString(deviceConfig.apiKey);
  json += ",\"apiKeyRequired\":";
  json += deviceConfig.apiKey.isEmpty() ? "false" : "true";
  json += ",\"wifiConfigured\":";
  json += deviceConfig.wifiSsid.isEmpty() ? "false" : "true";
  json += ",\"wifiSsid\":";
  json += jsonString(deviceConfig.wifiSsid);
  json += ",\"timeZoneLabel\":";
  json += jsonString(deviceConfig.timeZoneLabel);
  json += ",\"timeZoneTz\":";
  json += jsonString(deviceConfig.timeZoneTz);
  json += ",\"recoveryMode\":";
  json += isRecoveryModeActive() ? "true" : "false";
  json += "}";
  return json;
}

String wifiJson() {
  String json = "{";
  json += "\"wifiConfigured\":";
  json += deviceConfig.wifiSsid.isEmpty() ? "false" : "true";
  json += ",\"stationConnected\":";
  json += (WiFi.status() == WL_CONNECTED) ? "true" : "false";
  json += ",\"wifiSsid\":";
  json += jsonString(deviceConfig.wifiSsid);
  json += ",\"staIp\":";
  json += jsonString(WiFi.localIP().toString());
  json += ",\"recoveryMode\":";
  json += isRecoveryModeActive() ? "true" : "false";
  json += "}";
  return json;
}

String bleDeviceInfoJson() {
  String json = "{";
  json += "\"deviceId\":";
  json += jsonString(deviceConfig.deviceId);
  json += ",\"deviceName\":";
  json += jsonString(deviceConfig.deviceName);
  json += ",\"hostname\":";
  json += jsonString(deviceConfig.hostname);
  json += ",\"apSsid\":";
  json += jsonString(deviceConfig.apSsid);
  json += ",\"apiKey\":";
  json += jsonString(deviceConfig.apiKey);
  json += ",\"timeZoneLabel\":";
  json += jsonString(deviceConfig.timeZoneLabel);
  json += ",\"timeZoneTz\":";
  json += jsonString(deviceConfig.timeZoneTz);
  json += ",\"wifiConfigured\":";
  json += deviceConfig.wifiSsid.isEmpty() ? "false" : "true";
  json += ",\"wifiSsid\":";
  json += jsonString(deviceConfig.wifiSsid);
  json += "}";
  return json;
}

String bleWifiStatusJson() {
  String json = "{";
  json += "\"wifiConfigured\":";
  json += deviceConfig.wifiSsid.isEmpty() ? "false" : "true";
  json += ",\"stationConnected\":";
  json += (WiFi.status() == WL_CONNECTED) ? "true" : "false";
  json += ",\"wifiSsid\":";
  json += jsonString(deviceConfig.wifiSsid);
  json += ",\"staIp\":";
  json += jsonString(WiFi.localIP().toString());
  json += ",\"hostname\":";
  json += jsonString(deviceConfig.hostname);
  json += ",\"deviceName\":";
  json += jsonString(deviceConfig.deviceName);
  json += "}";
  return json;
}

void refreshBleCharacteristics() {
  if (!bleStarted) return;

  if (bleDeviceInfoCharacteristic != nullptr) {
    bleDeviceInfoCharacteristic->setValue(bleDeviceInfoJson().c_str());
  }
  if (bleWifiSsidCharacteristic != nullptr) {
    bleWifiSsidCharacteristic->setValue(deviceConfig.wifiSsid.c_str());
  }
  if (bleWifiPasswordCharacteristic != nullptr) {
    bleWifiPasswordCharacteristic->setValue("");
  }
  if (bleDeviceNameCharacteristic != nullptr) {
    bleDeviceNameCharacteristic->setValue(deviceConfig.deviceName.c_str());
  }
  if (bleApiKeyCharacteristic != nullptr) {
    bleApiKeyCharacteristic->setValue(deviceConfig.apiKey.c_str());
  }
  if (bleTimeZoneLabelCharacteristic != nullptr) {
    bleTimeZoneLabelCharacteristic->setValue(deviceConfig.timeZoneLabel.c_str());
  }
  if (bleTimeZoneTzCharacteristic != nullptr) {
    bleTimeZoneTzCharacteristic->setValue(deviceConfig.timeZoneTz.c_str());
  }
  if (bleWifiStatusCharacteristic != nullptr) {
    bleWifiStatusCharacteristic->setValue(bleWifiStatusJson().c_str());
  }
}

bool enqueueFeedSteps(long signedSteps, const char *origin, String &errorMessage) {
  if (signedSteps == 0) {
    errorMessage = "steps must be > 0";
    return false;
  }

  if (labs(signedSteps) > Config::kMaxCommandSteps) {
    errorMessage = "steps too high";
    return false;
  }

  const long nextQueue = pendingSteps + signedSteps;
  if (labs(nextQueue) > Config::kMaxQueueSteps) {
    errorMessage = "queue full";
    return false;
  }

  pendingSteps = nextQueue;
  Serial.print("[FEED] ");
  Serial.print(origin);
  Serial.print(" | queued=");
  Serial.print(signedSteps);
  Serial.print(" | pending=");
  Serial.print(pendingSteps);
  Serial.print(" | speed=");
  Serial.println(currentSpeedSps);
  return true;
}

void serviceSchedules() {
  if (!clockSynced || scheduleCount == 0) return;

  const uint32_t nowMs = millis();
  if ((uint32_t)(nowMs - lastScheduleServiceAtMs) < Config::kScheduleServiceIntervalMs) return;
  lastScheduleServiceAtMs = nowMs;

  struct tm timeInfo;
  if (!getLocalTime(&timeInfo, 50)) {
    clockSynced = false;
    return;
  }

  for (int i = 0; i < scheduleCount; ++i) {
    FeedingSchedule &schedule = schedules[i];
    if (!schedule.enabled) continue;

    if (schedule.hour == static_cast<uint8_t>(timeInfo.tm_hour) &&
        schedule.minute == static_cast<uint8_t>(timeInfo.tm_min) &&
        schedule.lastTriggeredDayOfYear != timeInfo.tm_yday) {
      String errorMessage;
      if (enqueueFeedSteps(schedule.steps, "schedule", errorMessage)) {
        schedule.lastTriggeredDayOfYear = timeInfo.tm_yday;
        Serial.print("[SCHEDULE] Triggered ");
        Serial.print(formatScheduleTime(schedule));
        Serial.print(" | turns=");
        Serial.print(schedule.turns, 2);
        Serial.print(" | day=");
        Serial.println(timeInfo.tm_yday);
      } else {
        Serial.print("[SCHEDULE] Trigger failed for ");
        Serial.print(formatScheduleTime(schedule));
        Serial.print(" | ");
        Serial.println(errorMessage);
      }
    }
  }
}

void stopBleProvisioning() {
  if (!bleStarted) return;

  Serial.println("[BLE] Stopping provisioning service.");
  BLEDevice::stopAdvertising();
  BLEDevice::deinit(false);

  bleServer = nullptr;
  bleService = nullptr;
  bleDeviceInfoCharacteristic = nullptr;
  bleWifiSsidCharacteristic = nullptr;
  bleWifiPasswordCharacteristic = nullptr;
  bleDeviceNameCharacteristic = nullptr;
  bleWifiApplyCharacteristic = nullptr;
  bleWifiStatusCharacteristic = nullptr;
  bleStarted = false;
}

void handleOptions() { sendJson(204, "{}"); }

void handleRoot() {
  logRequestSummary("root");
  String json = "{";
  json += "\"name\":\"fish-feeder\",";
  json += "\"status\":\"ok\",";
  json += "\"routes\":[";
  json += "\"GET /status\",";
  json += "\"GET /time\",";
  json += "\"GET /schedule\",";
  json += "\"GET /device\",";
  json += "\"GET|POST /device/config?name=Bac%20Salon&key=feedme\",";
  json += "\"GET /wifi/status\",";
  json += "\"GET|POST /wifi/config?ssid=MonWifi&password=MonMotDePasse\",";
  json += "\"GET|POST /wifi/forget?key=feedme\",";
  json += "\"GET|POST /schedule/config?payload=08:00,1,0.50;18:30,1,0.75&key=feedme\",";
  json += "\"GET|POST /feed?steps=2048&dir=1&sps=700&key=feedme\",";
  json += "\"GET|POST /feed?turns=0.5&dir=1&key=feedme\",";
  json += "\"GET|POST /stop?key=feedme\"";
  json += "]}";

  sendJson(200, json);
}

void handleStatus() {
  logRequestSummary("status");
  sendJson(200, statusJson());
}

void handleTime() {
  logRequestSummary("time");
  sendJson(200, clockJson());
}

void handleDevice() {
  logRequestSummary("device");
  sendJson(200, deviceJson());
}

void handleSchedule() {
  logRequestSummary("schedule");
  sendJson(200, schedulesJson());
}

void handleDeviceConfig() {
  logRequestSummary("device_config");
  if (!isAuthorized()) {
    Serial.println("[HTTP] Unauthorized device config request.");
    sendJson(401, "{\"error\":\"unauthorized\"}");
    return;
  }

  bool changed = false;

  if (server.hasArg("name")) {
    deviceConfig.deviceName = server.arg("name");
    saveStringPreference("device_name", deviceConfig.deviceName);
    changed = true;
  }

  if (server.hasArg("hostname")) {
    deviceConfig.hostname = server.arg("hostname");
    saveStringPreference("hostname", deviceConfig.hostname);
    changed = true;
  }

  if (server.hasArg("apiKey")) {
    deviceConfig.apiKey = server.arg("apiKey");
    saveStringPreference("api_key", deviceConfig.apiKey);
    changed = true;
  }

  if (server.hasArg("timeZoneLabel")) {
    deviceConfig.timeZoneLabel = server.arg("timeZoneLabel");
    saveStringPreference("tz_label", deviceConfig.timeZoneLabel);
    changed = true;
  }

  if (server.hasArg("timeZoneTz")) {
    deviceConfig.timeZoneTz = server.arg("timeZoneTz");
    saveStringPreference("tz_value", deviceConfig.timeZoneTz);
    clockConfigured = false;
    changed = true;
  }

  if (!changed) {
    sendJson(400, "{\"error\":\"no config values provided\"}");
    return;
  }

  refreshMdns();
  refreshBleCharacteristics();
  sendJson(200, "{\"ok\":true,\"message\":\"device config updated\"}");
}

void handleWifiStatus() {
  logRequestSummary("wifi_status");
  sendJson(200, wifiJson());
}

void handleWifiConfig() {
  logRequestSummary("wifi_config");
  if (!isAuthorized()) {
    Serial.println("[HTTP] Unauthorized Wi-Fi config request.");
    sendJson(401, "{\"error\":\"unauthorized\"}");
    return;
  }

  const String ssid = server.arg("ssid");
  const String password = server.arg("password");

  if (ssid.isEmpty()) {
    sendJson(400, "{\"error\":\"ssid is required\"}");
    return;
  }

  deviceConfig.wifiSsid = ssid;
  deviceConfig.wifiPassword = password;
  saveStringPreference("wifi_ssid", deviceConfig.wifiSsid);
  saveStringPreference("wifi_pass", deviceConfig.wifiPassword);

  WiFi.disconnect(true, true);
  WiFi.mode(WIFI_AP_STA);
  WiFi.softAP(deviceConfig.apSsid.c_str(), Config::kApPassword);

  const bool connected = connectStation(false);
  refreshMdns();
  refreshBleCharacteristics();
  updateBleProvisioningState(true);

  String json = "{";
  json += "\"ok\":true,";
  json += "\"saved\":true,";
  json += "\"stationConnected\":";
  json += connected ? "true" : "false";
  json += ",\"staIp\":";
  json += jsonString(WiFi.localIP().toString());
  json += "}";
  sendJson(200, json);
}

void handleWifiForget() {
  logRequestSummary("wifi_forget");
  if (!isAuthorized()) {
    Serial.println("[HTTP] Unauthorized Wi-Fi forget request.");
    sendJson(401, "{\"error\":\"unauthorized\"}");
    return;
  }

  clearWifiPreferences();
  deviceConfig.wifiSsid = "";
  deviceConfig.wifiPassword = "";
  WiFi.disconnect(true, true);
  WiFi.mode(WIFI_AP);
  WiFi.softAP(deviceConfig.apSsid.c_str(), Config::kApPassword);
  refreshMdns();
  refreshBleCharacteristics();
  updateBleProvisioningState(true);

  sendJson(200, "{\"ok\":true,\"message\":\"wifi credentials cleared\"}");
}

void handleScheduleConfig() {
  logRequestSummary("schedule_config");
  if (!isAuthorized()) {
    Serial.println("[HTTP] Unauthorized schedule config request.");
    sendJson(401, "{\"error\":\"unauthorized\"}");
    return;
  }

  const String payload = server.arg("payload");
  if (!server.hasArg("payload")) {
    sendJson(400, "{\"error\":\"payload is required\"}");
    return;
  }

  String errorMessage;
  if (!parseSchedulesPayload(payload, errorMessage)) {
    String json = "{\"error\":";
    json += jsonString(errorMessage);
    json += "}";
    sendJson(400, json);
    return;
  }

  saveSchedules();
  Serial.print("[SCHEDULE] Saved ");
  Serial.print(scheduleCount);
  Serial.print(" schedule(s): ");
  Serial.println(serializeSchedules());

  String json = "{";
  json += "\"ok\":true,";
  json += "\"saved\":true,";
  json += "\"count\":";
  json += String(scheduleCount);
  json += "}";
  sendJson(200, json);
}

void handleStop() {
  logRequestSummary("stop");
  if (!isAuthorized()) {
    Serial.println("[HTTP] Unauthorized stop request.");
    sendJson(401, "{\"error\":\"unauthorized\"}");
    return;
  }

  pendingSteps = 0;
  disableCoils();
  sendJson(200, "{\"ok\":true,\"message\":\"stopped\"}");
}

void handleFeed() {
  logRequestSummary("feed");
  if (!isAuthorized()) {
    Serial.println("[HTTP] Unauthorized feed request.");
    sendJson(401, "{\"error\":\"unauthorized\"}");
    return;
  }

  long requestedSteps = Config::kDefaultFeedSteps;
  bool hasAmount = false;

  if (server.hasArg("steps")) {
    long parsedSteps = 0;
    if (!parseLongStrict(server.arg("steps"), parsedSteps)) {
      sendJson(400, "{\"error\":\"invalid steps\"}");
      return;
    }
    requestedSteps = parsedSteps;
    hasAmount = true;
  }

  if (server.hasArg("turns")) {
    float turns = 0.0f;
    if (!parseFloatStrict(server.arg("turns"), turns)) {
      sendJson(400, "{\"error\":\"invalid turns\"}");
      return;
    }
    requestedSteps = lroundf(turns * Config::kStepsPerRevolution);
    hasAmount = true;
  }

  if (!hasAmount) {
    requestedSteps = Config::kDefaultFeedSteps;
  }

  int dir = 1;
  if (server.hasArg("dir")) {
    long parsedDir = 0;
    if (!parseLongStrict(server.arg("dir"), parsedDir) ||
        (parsedDir != 1 && parsedDir != -1)) {
      sendJson(400, "{\"error\":\"dir must be 1 or -1\"}");
      return;
    }
    dir = static_cast<int>(parsedDir);
  }

  if (server.hasArg("sps")) {
    long parsedSpeed = 0;
    if (!parseLongStrict(server.arg("sps"), parsedSpeed) ||
        parsedSpeed < Config::kMinSpeedSps ||
        parsedSpeed > Config::kMaxSpeedSps) {
      String msg = "{\"error\":\"sps out of range (";
      msg += String(Config::kMinSpeedSps);
      msg += "-";
      msg += String(Config::kMaxSpeedSps);
      msg += ")\"}";
      sendJson(400, msg);
      return;
    }
    setSpeedSps(static_cast<int>(parsedSpeed));
  }

  requestedSteps = labs(requestedSteps);
  if (requestedSteps == 0) {
    sendJson(400, "{\"error\":\"steps must be > 0\"}");
    return;
  }
  if (requestedSteps > Config::kMaxCommandSteps) {
    sendJson(400, "{\"error\":\"steps too high\"}");
    return;
  }

  const long signedSteps = requestedSteps * dir;
  String errorMessage;
  if (!enqueueFeedSteps(signedSteps, "manual", errorMessage)) {
    int code = 400;
    if (errorMessage == "queue full") code = 429;

    String json = "{\"error\":";
    json += jsonString(errorMessage);
    json += "}";
    sendJson(code, json);
    return;
  }

  String response = "{\"ok\":true,\"queuedSteps\":";
  response += String(signedSteps);
  response += ",\"pendingSteps\":";
  response += String(pendingSteps);
  response += ",\"speedSps\":";
  response += String(currentSpeedSps);
  response += "}";
  sendJson(200, response);
}

void handleNotFound() {
  logRequestSummary("not_found");
  if (server.method() == HTTP_OPTIONS) {
    handleOptions();
    return;
  }
  sendJson(404, "{\"error\":\"not found\"}");
}

void applyBleProvisioning() {
  bool configChanged = false;

  if (!pendingBleDeviceName.isEmpty()) {
    deviceConfig.deviceName = pendingBleDeviceName;
    saveStringPreference("device_name", deviceConfig.deviceName);
    configChanged = true;
  }

  if (!pendingBleApiKey.isEmpty()) {
    deviceConfig.apiKey = pendingBleApiKey;
    saveStringPreference("api_key", deviceConfig.apiKey);
    configChanged = true;
  }

  if (!pendingBleTimeZoneLabel.isEmpty()) {
    deviceConfig.timeZoneLabel = pendingBleTimeZoneLabel;
    saveStringPreference("tz_label", deviceConfig.timeZoneLabel);
    configChanged = true;
  }

  if (!pendingBleTimeZoneTz.isEmpty()) {
    deviceConfig.timeZoneTz = pendingBleTimeZoneTz;
    saveStringPreference("tz_value", deviceConfig.timeZoneTz);
    clockConfigured = false;
    configChanged = true;
  }

  if (!pendingBleWifiSsid.isEmpty()) {
    deviceConfig.wifiSsid = pendingBleWifiSsid;
    deviceConfig.wifiPassword = pendingBleWifiPassword;
    saveStringPreference("wifi_ssid", deviceConfig.wifiSsid);
    saveStringPreference("wifi_pass", deviceConfig.wifiPassword);
    configChanged = true;
  }

  if (configChanged) {
    WiFi.disconnect(true, true);
    WiFi.mode(deviceConfig.wifiSsid.isEmpty() ? WIFI_AP : WIFI_AP_STA);
    WiFi.softAP(deviceConfig.apSsid.c_str(), Config::kApPassword);

    bool connected = false;
    if (!deviceConfig.wifiSsid.isEmpty()) {
      connected = connectStation(false);
    }

    refreshMdns();
    refreshBleCharacteristics();
    syncClock(true);
    updateBleProvisioningState(true);

    Serial.print("BLE provisioning applied. STA connected: ");
    Serial.println(connected ? "yes" : "no");
    if (connected) {
      Serial.print("STA IP: ");
      Serial.println(WiFi.localIP());
    }
  }

  pendingBleDeviceName = "";
  pendingBleWifiSsid = "";
  pendingBleWifiPassword = "";
  pendingBleApiKey = "";
  pendingBleTimeZoneLabel = "";
  pendingBleTimeZoneTz = "";
}

class BleServerCallbacks : public BLEServerCallbacks {
  void onConnect(BLEServer *serverInstance) override {
    Serial.println("BLE client connected.");
    BLEServerCallbacks::onConnect(serverInstance);
  }

  void onDisconnect(BLEServer *serverInstance) override {
    Serial.println("BLE client disconnected.");
    if (bleStarted && bleShouldBeActive) {
      serverInstance->getAdvertising()->start();
    }
    BLEServerCallbacks::onDisconnect(serverInstance);
  }
};

class BleWifiSsidCallbacks : public BLECharacteristicCallbacks {
  void onWrite(BLECharacteristic *characteristic) override {
    pendingBleWifiSsid = stringFromCharacteristic(characteristic);
    characteristic->setValue(pendingBleWifiSsid.c_str());
    Serial.print("BLE Wi-Fi SSID received: ");
    Serial.println(pendingBleWifiSsid);
  }
};

class BleWifiPasswordCallbacks : public BLECharacteristicCallbacks {
  void onWrite(BLECharacteristic *characteristic) override {
    pendingBleWifiPassword = stringFromCharacteristic(characteristic);
    characteristic->setValue("");
    Serial.println("BLE Wi-Fi password received.");
  }
};

class BleDeviceNameCallbacks : public BLECharacteristicCallbacks {
  void onWrite(BLECharacteristic *characteristic) override {
    pendingBleDeviceName = stringFromCharacteristic(characteristic);
    characteristic->setValue(pendingBleDeviceName.c_str());
    Serial.print("BLE device name received: ");
    Serial.println(pendingBleDeviceName);
  }
};

class BleApiKeyCallbacks : public BLECharacteristicCallbacks {
  void onWrite(BLECharacteristic *characteristic) override {
    pendingBleApiKey = stringFromCharacteristic(characteristic);
    characteristic->setValue("");
    Serial.println("BLE API key received.");
  }
};

class BleTimeZoneLabelCallbacks : public BLECharacteristicCallbacks {
  void onWrite(BLECharacteristic *characteristic) override {
    pendingBleTimeZoneLabel = stringFromCharacteristic(characteristic);
    characteristic->setValue(pendingBleTimeZoneLabel.c_str());
    Serial.print("BLE time zone label received: ");
    Serial.println(pendingBleTimeZoneLabel);
  }
};

class BleTimeZoneTzCallbacks : public BLECharacteristicCallbacks {
  void onWrite(BLECharacteristic *characteristic) override {
    pendingBleTimeZoneTz = stringFromCharacteristic(characteristic);
    characteristic->setValue(pendingBleTimeZoneTz.c_str());
    clockConfigured = false;
    Serial.print("BLE time zone TZ received: ");
    Serial.println(pendingBleTimeZoneTz);
  }
};

class BleApplyCallbacks : public BLECharacteristicCallbacks {
  void onWrite(BLECharacteristic *characteristic) override {
    const String value = stringFromCharacteristic(characteristic);
    if (value == "1" || value.equalsIgnoreCase("apply")) {
      bleApplyRequested = true;
      Serial.println("BLE apply requested.");
    }
  }
};

void startBleProvisioning() {
  if (bleStarted) return;

  BLEDevice::init(deviceConfig.apSsid.c_str());

  bleServer = BLEDevice::createServer();
  bleServer->setCallbacks(new BleServerCallbacks());

  bleService = bleServer->createService(Config::kBleServiceUuid);

  bleDeviceInfoCharacteristic = bleService->createCharacteristic(
      Config::kBleDeviceInfoUuid, BLECharacteristic::PROPERTY_READ);

  bleWifiSsidCharacteristic = bleService->createCharacteristic(
      Config::kBleWifiSsidUuid,
      BLECharacteristic::PROPERTY_READ | BLECharacteristic::PROPERTY_WRITE);
  bleWifiSsidCharacteristic->setCallbacks(new BleWifiSsidCallbacks());

  bleWifiPasswordCharacteristic = bleService->createCharacteristic(
      Config::kBleWifiPasswordUuid, BLECharacteristic::PROPERTY_WRITE);
  bleWifiPasswordCharacteristic->setCallbacks(new BleWifiPasswordCallbacks());

  bleDeviceNameCharacteristic = bleService->createCharacteristic(
      Config::kBleDeviceNameUuid,
      BLECharacteristic::PROPERTY_READ | BLECharacteristic::PROPERTY_WRITE);
  bleDeviceNameCharacteristic->setCallbacks(new BleDeviceNameCallbacks());

  bleApiKeyCharacteristic = bleService->createCharacteristic(
      Config::kBleApiKeyUuid, BLECharacteristic::PROPERTY_WRITE);
  bleApiKeyCharacteristic->setCallbacks(new BleApiKeyCallbacks());

  bleTimeZoneTzCharacteristic = bleService->createCharacteristic(
      Config::kBleTimeZoneTzUuid,
      BLECharacteristic::PROPERTY_READ | BLECharacteristic::PROPERTY_WRITE);
  bleTimeZoneTzCharacteristic->setCallbacks(new BleTimeZoneTzCallbacks());

  bleTimeZoneLabelCharacteristic = bleService->createCharacteristic(
      Config::kBleTimeZoneLabelUuid,
      BLECharacteristic::PROPERTY_READ | BLECharacteristic::PROPERTY_WRITE);
  bleTimeZoneLabelCharacteristic->setCallbacks(new BleTimeZoneLabelCallbacks());

  bleWifiApplyCharacteristic = bleService->createCharacteristic(
      Config::kBleWifiApplyUuid, BLECharacteristic::PROPERTY_WRITE);
  bleWifiApplyCharacteristic->setCallbacks(new BleApplyCallbacks());

  bleWifiStatusCharacteristic = bleService->createCharacteristic(
      Config::kBleWifiStatusUuid, BLECharacteristic::PROPERTY_READ);

  bleService->start();
  bleStarted = true;
  refreshBleCharacteristics();

  BLEAdvertising *advertising = BLEDevice::getAdvertising();
  advertising->addServiceUUID(Config::kBleServiceUuid);
  advertising->setScanResponse(true);
  advertising->setMinPreferred(0x06);
  advertising->setMinPreferred(0x12);
  BLEDevice::startAdvertising();

  Serial.print("BLE provisioning ready: ");
  Serial.println(deviceConfig.apSsid);
}

void updateBleProvisioningState(bool verbose) {
  const bool shouldBeActiveNow = shouldBleBeActive();
  if (shouldBeActiveNow == bleShouldBeActive && bleStarted == shouldBeActiveNow) return;

  bleShouldBeActive = shouldBeActiveNow;

  if (shouldBeActiveNow) {
    startBleProvisioning();
    if (verbose) {
      if (isRecoveryModeActive()) {
        Serial.println("[BLE] Provisioning active: recovery mode.");
      } else if (deviceConfig.wifiSsid.isEmpty()) {
        Serial.println("[BLE] Provisioning active: no Wi-Fi configured.");
      } else {
        Serial.println("[BLE] Provisioning active: Wi-Fi disconnected or connection failed.");
      }
    }
  } else {
    stopBleProvisioning();
    if (verbose) {
      Serial.println("[BLE] Provisioning disabled: Wi-Fi connected.");
    }
  }
}

void serviceBleProvisioningState() {
  const uint32_t now = millis();
  if ((uint32_t)(now - lastBleStateServiceAtMs) < Config::kClockServiceIntervalMs) return;
  lastBleStateServiceAtMs = now;
  updateBleProvisioningState(false);
}

void setup() {
  Serial.begin(115200);
  delay(600);

  loadDeviceConfig();
  loadSchedules();

  Serial.println();
  Serial.println("Booting fish feeder...");
  Serial.printf("Device ID: %s\n", deviceConfig.deviceId.c_str());
  Serial.printf("Hostname: %s\n", deviceConfig.hostname.c_str());
  Serial.printf("AP SSID: %s\n", deviceConfig.apSsid.c_str());
  Serial.printf("Motor pins: IN1=%u IN2=%u IN3=%u IN4=%u\n", Config::kIn1Pin,
                Config::kIn2Pin, Config::kIn3Pin, Config::kIn4Pin);
  Serial.printf("Recovery pin: GPIO%u (active LOW, timeout %lus)\n", Config::kRecoveryPin,
                static_cast<unsigned long>(Config::kRecoveryTimeoutMs / 1000UL));
  Serial.printf("Schedules loaded: %d\n", scheduleCount);

  pinMode(Config::kIn1Pin, OUTPUT);
  pinMode(Config::kIn2Pin, OUTPUT);
  pinMode(Config::kIn3Pin, OUTPUT);
  pinMode(Config::kIn4Pin, OUTPUT);
  pinMode(Config::kRecoveryPin, INPUT_PULLUP);
  disableCoils();

  Serial.println("Motor pins configured.");

  setSpeedSps(Config::kDefaultSpeedSps);
  startNetworking();
  serviceRecoveryMode();
  updateBleProvisioningState(true);

  const char *headerKeys[] = {"X-Api-Key"};
  server.collectHeaders(headerKeys, 1);

  server.on("/", HTTP_GET, handleRoot);
  server.on("/status", HTTP_GET, handleStatus);
  server.on("/time", HTTP_GET, handleTime);
  server.on("/schedule", HTTP_GET, handleSchedule);
  server.on("/schedule/config", HTTP_GET, handleScheduleConfig);
  server.on("/schedule/config", HTTP_POST, handleScheduleConfig);
  server.on("/device", HTTP_GET, handleDevice);
  server.on("/device/config", HTTP_GET, handleDeviceConfig);
  server.on("/device/config", HTTP_POST, handleDeviceConfig);
  server.on("/wifi/status", HTTP_GET, handleWifiStatus);
  server.on("/wifi/config", HTTP_GET, handleWifiConfig);
  server.on("/wifi/config", HTTP_POST, handleWifiConfig);
  server.on("/wifi/forget", HTTP_GET, handleWifiForget);
  server.on("/wifi/forget", HTTP_POST, handleWifiForget);
  server.on("/feed", HTTP_GET, handleFeed);
  server.on("/feed", HTTP_POST, handleFeed);
  server.on("/stop", HTTP_GET, handleStop);
  server.on("/stop", HTTP_POST, handleStop);
  server.onNotFound(handleNotFound);
  server.begin();

  Serial.println("Fish feeder ESP32 ready.");
  Serial.println("Use /status, /time, /schedule, /device and /wifi/* endpoints.");
  Serial.println("BLE onboarding service is active.");
}

void loop() {
  if (bleApplyRequested) {
    bleApplyRequested = false;
    applyBleProvisioning();
  }

  serviceRecoveryMode();
  serviceClock();
  serviceBleProvisioningState();
  serviceSchedules();
  server.handleClient();
  serviceMotor();
}
