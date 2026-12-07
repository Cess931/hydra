// HydroSense water sensors - ESP32 DevKit
//   pH board (PH-4502C)  Po -> D34, V+ -> 3V3, G -> GND
//   DS18B20 adapter      DAT -> D4, VCC -> 3V3, GND -> GND  (adapter has its own pull-up)
// Sends { ph, temp, phVoltage } to the HydroSense site every 5 s.
//
// pH calibration is stored in the ESP32 flash (survives power loss).
// Calibrate from Serial Monitor (115200, "Newline"):
//   cal7  -> probe in pH 7 buffer, saves current voltage as pH 7
//   cal4  -> probe in pH 4 buffer, saves slope from pH 7 and pH 4 points
//   cal10 -> probe in pH 10 buffer, same as cal4 but with pH 10
//   tref 24.8 -> water temp from a trusted thermometer; saves the offset
//   toff 0    -> set the temperature offset directly (e.g. toff -0.3)
//   show  -> print calibration
//   reset -> back to defaults
//
// Libraries: OneWire, DallasTemperature. Board: ESP32 Dev Module.
// Fill in WIFI_SSID, WIFI_PASSWORD and DEVICE_KEY before uploading. Never commit the real values.

#include <WiFi.h>
#include <HTTPClient.h>
#include <WiFiClientSecure.h>
#include <Preferences.h>
#include <OneWire.h>
#include <DallasTemperature.h>

const char* WIFI_SSID     = "YOUR_WIFI";
const char* WIFI_PASSWORD = "YOUR_PASSWORD";
const char* SYSTEM_ID     = "HS-4FBDF4";
const char* DEVICE_KEY    = "YOUR_DEVICE_KEY";
const char* SITE          = "https://hydra-five-blue.vercel.app";

const int PH_PIN   = 34;
const int TEMP_PIN = 4;
const unsigned long SEND_EVERY_MS = 5000;

// Defaults for PH-4502C powered from 3V3 (about 1.43 V in neutral water)
const float DEFAULT_PH7_V  = 1.43f;
const float DEFAULT_SLOPE  = -5.70f;  // pH change per volt

Preferences prefs;
float ph7Voltage = DEFAULT_PH7_V;
float phSlope    = DEFAULT_SLOPE;
float tempOffset = 0.0f;   // added to every DS18B20 reading
float lastTemp   = NAN;    // smoothed value
float rawTemp    = NAN;    // last raw median

OneWire oneWire(TEMP_PIN);
DallasTemperature tempSensor(&oneWire);
int tempCount = 0;

float readPhVoltage() {
  // 40 samples, drop the 5 lowest and 5 highest, average the rest
  uint16_t s[40];
  for (int i = 0; i < 40; i++) {
    s[i] = analogReadMilliVolts(PH_PIN);
    delay(4);
  }
  for (int i = 1; i < 40; i++)
    for (int j = i; j > 0 && s[j - 1] > s[j]; j--) { uint16_t t = s[j]; s[j] = s[j - 1]; s[j - 1] = t; }
  uint32_t sum = 0;
  for (int i = 5; i < 35; i++) sum += s[i];
  return (sum / 30.0f) / 1000.0f;
}

float toPh(float v) { return constrain(7.0f + (v - ph7Voltage) * phSlope, 0.0f, 14.0f); }

void loadCalibration() {
  prefs.begin("hydra", false);
  ph7Voltage = prefs.getFloat("ph7v", DEFAULT_PH7_V);
  phSlope    = prefs.getFloat("slope", DEFAULT_SLOPE);
  tempOffset = prefs.getFloat("toff", 0.0f);
}

// DS18B20 at 12-bit (0.0625 C steps): median of 3 reads, drop glitches, light smoothing
bool readTemp(float& out) {
  float r[3];
  int n = 0;
  for (int i = 0; i < 3; i++) {
    tempSensor.requestTemperatures();
    float t = tempSensor.getTempCByIndex(0);
    if (t > -50 && t < 85 && t != 85.0f) r[n++] = t;  // -127 = not connected, 85 = power-on glitch
  }
  if (!n) return false;
  for (int i = 1; i < n; i++)
    for (int j = i; j > 0 && r[j - 1] > r[j]; j--) { float x = r[j]; r[j] = r[j - 1]; r[j - 1] = x; }
  rawTemp = r[n / 2];
  float t = rawTemp + tempOffset;
  if (isnan(lastTemp) || fabs(t - lastTemp) > 3.0f) lastTemp = t;  // first reading or real jump
  else lastTemp = lastTemp * 0.6f + t * 0.4f;
  out = lastTemp;
  return true;
}

void showCalibration() {
  Serial.printf("Calibration: pH7 = %.3f V, slope = %.3f pH/V, temp offset = %+.2f C\n", ph7Voltage, phSlope, tempOffset);
}

void handleSerial() {
  if (!Serial.available()) return;
  String cmd = Serial.readStringUntil('\n');
  cmd.trim();
  cmd.toLowerCase();
  if (cmd.startsWith("tref ") || cmd.startsWith("toff ")) {
    float x = cmd.substring(5).toFloat();
    if (cmd.startsWith("tref ")) {
      if (isnan(rawTemp)) { Serial.println("No temperature reading yet"); return; }
      tempOffset = x - rawTemp;
    } else tempOffset = x;
    if (fabs(tempOffset) > 5) { Serial.println("Offset over 5 C - check the sensor instead"); tempOffset = 0; }
    prefs.putFloat("toff", tempOffset);
    lastTemp = NAN;
    showCalibration();
    return;
  }
  float v = readPhVoltage();
  if (cmd == "cal7") {
    ph7Voltage = v;
    prefs.putFloat("ph7v", ph7Voltage);
    Serial.printf("Saved pH 7 at %.3f V\n", v);
  } else if (cmd == "cal4" || cmd == "cal10") {
    float target = cmd == "cal4" ? 4.0f : 10.0f;
    if (fabs(v - ph7Voltage) < 0.05f) { Serial.println("Voltage too close to pH 7 point - is the probe in the buffer?"); return; }
    phSlope = (target - 7.0f) / (v - ph7Voltage);
    prefs.putFloat("slope", phSlope);
    Serial.printf("Saved pH %.0f at %.3f V\n", target, v);
  } else if (cmd == "reset") {
    ph7Voltage = DEFAULT_PH7_V;
    phSlope = DEFAULT_SLOPE;
    tempOffset = 0;
    prefs.clear();
    Serial.println("Calibration reset");
  } else if (cmd != "show") {
    Serial.println("Commands: cal7, cal4, cal10, tref <C>, toff <C>, show, reset");
    return;
  }
  showCalibration();
}

void connectWifi() {
  if (WiFi.status() == WL_CONNECTED) return;
  Serial.printf("WiFi: connecting to %s", WIFI_SSID);
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  for (int i = 0; i < 40 && WiFi.status() != WL_CONNECTED; i++) {
    delay(500);
    Serial.print(".");
  }
  Serial.println(WiFi.status() == WL_CONNECTED ? " ok " + WiFi.localIP().toString() : " failed");
}

void setup() {
  Serial.begin(115200);
  Serial.setTimeout(50);
  delay(300);
  Serial.println("\nHydroSense sensors: pH D34, temp D4");
  analogSetPinAttenuation(PH_PIN, ADC_11db);
  loadCalibration();
  showCalibration();
  tempSensor.begin();
  tempSensor.setResolution(12);
  tempCount = tempSensor.getDeviceCount();
  Serial.printf("DS18B20 found: %d%s\n", tempCount, tempCount ? "" : "  (check DAT->D4, VCC->3V3, GND)");
  connectWifi();
}

void loop() {
  handleSerial();

  static unsigned long last = 0;
  if (millis() - last < SEND_EVERY_MS) return;
  last = millis();

  float v  = readPhVoltage();
  float ph = toPh(v);
  bool phOk = v > 0.05f && v < 3.05f;  // 0 = wire loose, 3.1 = input over range

  if (!tempCount) { tempSensor.begin(); tempSensor.setResolution(12); tempCount = tempSensor.getDeviceCount(); }  // hot-plug retry
  float t = NAN;
  bool tempOk = readTemp(t);
  if (!tempOk) tempCount = 0;

  Serial.printf("V=%.3f  pH=%.2f%s  temp=%s\n", v, ph, phOk ? "" : " (check pH wiring)",
                tempOk ? String(t, 2).c_str() : "no sensor");

  connectWifi();
  if (WiFi.status() != WL_CONNECTED) return;

  String body = "{\"phVoltage\":" + String(v, 3);
  if (phOk) body += ",\"ph\":" + String(ph, 2);
  if (tempOk) body += ",\"temp\":" + String(t, 2);
  body += "}";
  if (!phOk && !tempOk) return;

  WiFiClientSecure client;
  client.setInsecure();
  HTTPClient http;
  String url = String(SITE) + "/api/sensor-data?systemId=" + SYSTEM_ID + "&key=" + DEVICE_KEY;
  if (http.begin(client, url)) {
    http.addHeader("Content-Type", "application/json");
    int code = http.POST(body);
    Serial.printf("upload: %d %s\n", code, code == 200 ? "" : http.getString().c_str());
    http.end();
  }
}
