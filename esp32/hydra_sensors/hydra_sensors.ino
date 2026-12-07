// HydroSense water sensors - ESP32 DevKit
//   pH sensor (analog Po)          -> GPIO34
//   DS18B20 water temperature (DQ) -> GPIO4  (4.7k pull-up from DQ to 3.3V)
// Sends { ph, temp, phVoltage } to https://hydra-five-blue.vercel.app/api/sensor-data every 5 s.
//
// Libraries (Arduino Library Manager): "OneWire", "DallasTemperature"
// Board: "ESP32 Dev Module"
//
// Fill in WIFI_SSID, WIFI_PASSWORD and DEVICE_KEY (same key as the camera, shown in Admin > Cameras).
// Never commit the real values.

#include <WiFi.h>
#include <HTTPClient.h>
#include <WiFiClientSecure.h>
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

// pH calibration: voltage at pH 7 and slope (pH per volt).
// Typical PH-4502C at 3.3 V: about 2.5 V at pH 7, pH drops ~5.7 per extra volt.
// Calibrate: dip in pH 7 buffer, read "V=" from Serial, put it in PH7_VOLTAGE;
// then dip in pH 4 buffer and set PH_SLOPE = 3.0 / (V_pH4 - PH7_VOLTAGE).
float PH7_VOLTAGE = 2.50;
float PH_SLOPE    = -5.70;

OneWire oneWire(TEMP_PIN);
DallasTemperature tempSensor(&oneWire);

float readPhVoltage() {
  // Average 40 samples, drop noise
  uint32_t sum = 0;
  for (int i = 0; i < 40; i++) {
    sum += analogReadMilliVolts(PH_PIN);
    delay(5);
  }
  return (sum / 40.0f) / 1000.0f;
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
  delay(300);
  Serial.println("\nHydroSense sensors: pH GPIO34, temp GPIO4");
  analogSetPinAttenuation(PH_PIN, ADC_11db);  // 0 - ~3.1 V range
  tempSensor.begin();
  Serial.printf("DS18B20 found: %d\n", tempSensor.getDeviceCount());
  connectWifi();
}

void loop() {
  static unsigned long last = 0;
  if (millis() - last < SEND_EVERY_MS) return;
  last = millis();

  float v  = readPhVoltage();
  float ph = 7.0f + (v - PH7_VOLTAGE) * PH_SLOPE;
  ph = constrain(ph, 0.0f, 14.0f);

  tempSensor.requestTemperatures();
  float t = tempSensor.getTempCByIndex(0);
  bool tempOk = t > -50 && t < 85;  // -127 means not connected

  Serial.printf("V=%.3f  pH=%.2f  temp=%s\n", v, ph, tempOk ? String(t, 1).c_str() : "no sensor");

  connectWifi();
  if (WiFi.status() != WL_CONNECTED) return;

  String body = "{\"ph\":" + String(ph, 2) + ",\"phVoltage\":" + String(v, 3);
  if (tempOk) body += ",\"temp\":" + String(t, 1);
  body += "}";

  WiFiClientSecure client;
  client.setInsecure();  // Vercel HTTPS; skip cert pinning
  HTTPClient http;
  String url = String(SITE) + "/api/sensor-data?systemId=" + SYSTEM_ID + "&key=" + DEVICE_KEY;
  if (http.begin(client, url)) {
    http.addHeader("Content-Type", "application/json");
    int code = http.POST(body);
    Serial.printf("upload: %d %s\n", code, code == 200 ? "" : http.getString().c_str());
    http.end();
  }
}
