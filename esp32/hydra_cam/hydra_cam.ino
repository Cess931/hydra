// HydroSense ESP32-CAM uploader (AI-Thinker ESP32-CAM board)
// Sends a JPEG photo to the HydroSense website about once a second.
// No tunnel or port forwarding needed: the camera connects out to the site.
//
// Arduino IDE: Board "AI Thinker ESP32-CAM", PSRAM enabled.
// Fill in the 4 settings below (camera key is in Admin -> Cameras).

#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include "esp_camera.h"

const char* WIFI_SSID     = "YOUR_WIFI_NAME";
const char* WIFI_PASSWORD = "YOUR_WIFI_PASSWORD";
const char* SYSTEM_ID     = "HS-4FBDF4";              // Bill's system
const char* CAMERA_KEY    = "PASTE_CAMERA_KEY_HERE";  // from Admin -> Cameras

const char* SERVER  = "https://hydra-five-blue.vercel.app/api/camera-frame";
const unsigned long SEND_EVERY_MS = 1000;

// AI-Thinker pin map
#define PWDN_GPIO_NUM 32
#define RESET_GPIO_NUM -1
#define XCLK_GPIO_NUM 0
#define SIOD_GPIO_NUM 26
#define SIOC_GPIO_NUM 27
#define Y9_GPIO_NUM 35
#define Y8_GPIO_NUM 34
#define Y7_GPIO_NUM 39
#define Y6_GPIO_NUM 36
#define Y5_GPIO_NUM 21
#define Y4_GPIO_NUM 19
#define Y3_GPIO_NUM 18
#define Y2_GPIO_NUM 5
#define VSYNC_GPIO_NUM 25
#define HREF_GPIO_NUM 23
#define PCLK_GPIO_NUM 22

String url;

void connectWifi() {
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  Serial.print("Connecting to Wi-Fi");
  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print(".");
  }
  Serial.printf("\nConnected, IP %s\n", WiFi.localIP().toString().c_str());
}

void setup() {
  Serial.begin(115200);

  camera_config_t c = {};
  c.ledc_channel = LEDC_CHANNEL_0;
  c.ledc_timer = LEDC_TIMER_0;
  c.pin_d0 = Y2_GPIO_NUM; c.pin_d1 = Y3_GPIO_NUM; c.pin_d2 = Y4_GPIO_NUM; c.pin_d3 = Y5_GPIO_NUM;
  c.pin_d4 = Y6_GPIO_NUM; c.pin_d5 = Y7_GPIO_NUM; c.pin_d6 = Y8_GPIO_NUM; c.pin_d7 = Y9_GPIO_NUM;
  c.pin_xclk = XCLK_GPIO_NUM; c.pin_pclk = PCLK_GPIO_NUM; c.pin_vsync = VSYNC_GPIO_NUM;
  c.pin_href = HREF_GPIO_NUM; c.pin_sccb_sda = SIOD_GPIO_NUM; c.pin_sccb_scl = SIOC_GPIO_NUM;
  c.pin_pwdn = PWDN_GPIO_NUM; c.pin_reset = RESET_GPIO_NUM;
  c.xclk_freq_hz = 20000000;
  c.pixel_format = PIXFORMAT_JPEG;
  c.frame_size = FRAMESIZE_VGA;   // 640x480
  c.jpeg_quality = 12;            // 10-12 = clear picture (lower = better)
  c.fb_count = 2;
  c.grab_mode = CAMERA_GRAB_LATEST;
  c.fb_location = CAMERA_FB_IN_PSRAM;

  if (esp_camera_init(&c) != ESP_OK) {
    Serial.println("Camera init failed. Restarting...");
    delay(2000);
    ESP.restart();
  }

  connectWifi();
  url = String(SERVER) + "?systemId=" + SYSTEM_ID + "&key=" + CAMERA_KEY;
}

void loop() {
  static unsigned long last = 0;
  if (millis() - last < SEND_EVERY_MS) { delay(10); return; }
  last = millis();

  if (WiFi.status() != WL_CONNECTED) connectWifi();

  camera_fb_t* fb = esp_camera_fb_get();
  if (!fb) { Serial.println("Capture failed"); return; }

  WiFiClientSecure client;
  client.setInsecure();  // skip certificate check (simple setup)
  HTTPClient http;
  http.setTimeout(8000);
  if (http.begin(client, url)) {
    http.addHeader("Content-Type", "image/jpeg");
    int code = http.POST(fb->buf, fb->len);
    if (code != 200) Serial.printf("Upload failed: %d %s\n", code, http.getString().c_str());
    http.end();
  }
  esp_camera_fb_return(fb);
}
