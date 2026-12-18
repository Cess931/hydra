// HydroSense ESP32-CAM firmware (AI-Thinker ESP32-CAM)
//
// 1) Local HydroSense page at http://<camera-ip>/ : live view, snapshot,
//    picture settings and flash light (works on your home Wi-Fi).
// 2) Sends a photo to the HydroSense website about once a second, so Bill's
//    Plant Monitoring shows it from anywhere. No tunnel needed.
//
// 3) Works on any Wi-Fi: it remembers networks. If none is in range it opens
//    its own Wi-Fi "HydroSense-Cam" (password hydrosense). Join it with a phone,
//    a setup page opens: pick the Wi-Fi, type the password, done.
//    Also reachable as http://hydrasense-cam.local/ on the same network.
//    http://<camera-ip>/forget-wifi clears saved Wi-Fi and reopens setup.
//
// Arduino IDE: Board "AI Thinker ESP32-CAM". Library: "WiFiManager" (tzapu).
// WIFI_SSID / WIFI_PASSWORD are tried first; the camera key is in HydroSense Admin -> Cameras.

#include <WiFi.h>
#include <WiFiManager.h>
#include <ESPmDNS.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include "esp_camera.h"
#include "esp_http_server.h"
#include "page.h"

// Real Wi-Fi and camera key go in secrets.h next to this file (git-ignored, copy secrets.example.h)
#if __has_include("secrets.h")
#include "secrets.h"
#else
const char* WIFI_SSID     = "YOUR_WIFI_NAME";
const char* WIFI_PASSWORD = "YOUR_WIFI_PASSWORD";
// Backup network, tried when the first one is not in range (leave as-is to skip)
const char* WIFI2_SSID     = "YOUR_WIFI2_NAME";
const char* WIFI2_PASSWORD = "YOUR_WIFI2_PASSWORD";
const char* CAMERA_KEY    = "PASTE_CAMERA_KEY_HERE";   // leave as-is to skip website upload
#endif
// true = only ever join WIFI_SSID (no backup, no setup page); keeps retrying until it appears
const bool ONLY_FIRST_NETWORK = false;

const char* SYSTEM_ID = "HS-4FBDF4";                    // Bill's system
const char* SERVER    = "https://hydra-five-blue.vercel.app/api/camera-frame";
const unsigned long UPLOAD_EVERY_MS = 1000;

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
#define FLASH_LED_PIN 4

httpd_handle_t webServer = NULL;
httpd_handle_t streamServer = NULL;
int flashLevel = 0;
volatile unsigned long lastUploadOk = 0;
volatile int lastUploadCode = 0;

// ---------------------------------------------------------------- camera
bool startCamera() {
  camera_config_t c = {};
  c.ledc_channel = LEDC_CHANNEL_0;
  c.ledc_timer = LEDC_TIMER_0;
  c.pin_d0 = Y2_GPIO_NUM; c.pin_d1 = Y3_GPIO_NUM; c.pin_d2 = Y4_GPIO_NUM; c.pin_d3 = Y5_GPIO_NUM;
  c.pin_d4 = Y6_GPIO_NUM; c.pin_d5 = Y7_GPIO_NUM; c.pin_d6 = Y8_GPIO_NUM; c.pin_d7 = Y9_GPIO_NUM;
  c.pin_xclk = XCLK_GPIO_NUM; c.pin_pclk = PCLK_GPIO_NUM; c.pin_vsync = VSYNC_GPIO_NUM;
  c.pin_href = HREF_GPIO_NUM; c.pin_sccb_sda = SIOD_GPIO_NUM; c.pin_sccb_scl = SIOC_GPIO_NUM;
  c.pin_pwdn = PWDN_GPIO_NUM; c.pin_reset = RESET_GPIO_NUM;
  c.xclk_freq_hz = 5000000;     // 5 MHz: fewest stripes on this board
  c.pixel_format = PIXFORMAT_JPEG;
  c.frame_size = FRAMESIZE_XGA;  // 1024x768: sharpest size that stays stable
  c.jpeg_quality = 10;           // lower = better quality
  c.fb_count = 2;
  c.grab_mode = CAMERA_GRAB_LATEST;
  c.fb_location = CAMERA_FB_IN_PSRAM;
  if (!psramFound()) {
    c.frame_size = FRAMESIZE_QVGA;
    c.fb_count = 1;
    c.fb_location = CAMERA_FB_IN_DRAM;
  }
  if (esp_camera_init(&c) != ESP_OK) return false;
  // Sharpest picture tuning found for this camera
  sensor_t* s = esp_camera_sensor_get();
  s->set_whitebal(s, 1); s->set_awb_gain(s, 1);
  s->set_exposure_ctrl(s, 1); s->set_aec2(s, 0);  // aec2 (night boost) off: it turns dim scenes into red speckles
  s->set_gain_ctrl(s, 1); s->set_gainceiling(s, (gainceiling_t)2);
  s->set_bpc(s, 1); s->set_wpc(s, 1); s->set_raw_gma(s, 1); s->set_lenc(s, 1); s->set_dcw(s, 1);
  s->set_contrast(s, 1); s->set_saturation(s, 1);
  return true;
}

void setFlash(int level) {
  flashLevel = constrain(level, 0, 255);
  ledcWrite(FLASH_LED_PIN, flashLevel);
}

// ---------------------------------------------------------------- web pages
esp_err_t indexHandler(httpd_req_t* req) {
  httpd_resp_set_type(req, "text/html");
  return httpd_resp_send(req, PAGE_HTML, HTTPD_RESP_USE_STRLEN);
}

esp_err_t captureHandler(httpd_req_t* req) {
  camera_fb_t* fb = esp_camera_fb_get();
  if (!fb) return httpd_resp_send_500(req);
  httpd_resp_set_type(req, "image/jpeg");
  httpd_resp_set_hdr(req, "Access-Control-Allow-Origin", "*");
  httpd_resp_set_hdr(req, "Content-Disposition", "inline; filename=hydrasense.jpg");
  esp_err_t res = httpd_resp_send(req, (const char*)fb->buf, fb->len);
  esp_camera_fb_return(fb);
  return res;
}

esp_err_t statusHandler(httpd_req_t* req) {
  sensor_t* s = esp_camera_sensor_get();
  char json[460];
  snprintf(json, sizeof(json),
           "{\"xclk\":5,\"hydra\":1,\"framesize\":%d,\"quality\":%d,\"brightness\":%d,\"contrast\":%d,\"saturation\":%d,"
           "\"hmirror\":%d,\"vflip\":%d,\"flash\":%d,\"rssi\":%d,\"ip\":\"%s\",\"system\":\"%s\","
           "\"uploading\":%s,\"lastUpload\":%lu,\"uploadCode\":%d,\"uptime\":%lu}",
           s->status.framesize, s->status.quality, s->status.brightness, s->status.contrast,
           s->status.saturation, s->status.hmirror, s->status.vflip, flashLevel, WiFi.RSSI(),
           WiFi.localIP().toString().c_str(), SYSTEM_ID,
           strcmp(CAMERA_KEY, "PASTE_CAMERA_KEY_HERE") ? "true" : "false",
           lastUploadOk ? (millis() - lastUploadOk) / 1000 : 0UL, lastUploadCode, millis() / 1000);
  httpd_resp_set_type(req, "application/json");
  httpd_resp_set_hdr(req, "Access-Control-Allow-Origin", "*");
  return httpd_resp_send(req, json, HTTPD_RESP_USE_STRLEN);
}

esp_err_t controlHandler(httpd_req_t* req) {
  char query[96], var[32], val[16];
  if (httpd_req_get_url_query_str(req, query, sizeof(query)) != ESP_OK ||
      httpd_query_key_value(query, "var", var, sizeof(var)) != ESP_OK ||
      httpd_query_key_value(query, "val", val, sizeof(val)) != ESP_OK) {
    return httpd_resp_send_404(req);
  }
  int v = atoi(val);
  sensor_t* s = esp_camera_sensor_get();
  int res = 0;
  if (!strcmp(var, "framesize")) res = s->set_framesize(s, (framesize_t)v);
  else if (!strcmp(var, "quality")) res = s->set_quality(s, v);
  else if (!strcmp(var, "brightness")) res = s->set_brightness(s, v);
  else if (!strcmp(var, "contrast")) res = s->set_contrast(s, v);
  else if (!strcmp(var, "saturation")) res = s->set_saturation(s, v);
  else if (!strcmp(var, "hmirror")) res = s->set_hmirror(s, v);
  else if (!strcmp(var, "vflip")) res = s->set_vflip(s, v);
  else if (!strcmp(var, "flash")) setFlash(v);
  else res = -1;
  if (res) return httpd_resp_send_500(req);
  httpd_resp_set_hdr(req, "Access-Control-Allow-Origin", "*");
  return httpd_resp_send(req, "OK", 2);
}

// MJPEG live stream on port 81
#define BOUNDARY "hydrasenseframe"
esp_err_t streamHandler(httpd_req_t* req) {
  httpd_resp_set_type(req, "multipart/x-mixed-replace;boundary=" BOUNDARY);
  httpd_resp_set_hdr(req, "Access-Control-Allow-Origin", "*");
  char head[80];
  while (true) {
    camera_fb_t* fb = esp_camera_fb_get();
    if (!fb) return ESP_FAIL;
    size_t n = snprintf(head, sizeof(head), "\r\n--" BOUNDARY "\r\nContent-Type: image/jpeg\r\nContent-Length: %u\r\n\r\n", fb->len);
    esp_err_t res = httpd_resp_send_chunk(req, head, n);
    if (res == ESP_OK) res = httpd_resp_send_chunk(req, (const char*)fb->buf, fb->len);
    esp_camera_fb_return(fb);
    if (res != ESP_OK) return res;  // viewer closed the page
  }
}

esp_err_t forgetWifiHandler(httpd_req_t* req) {
  httpd_resp_sendstr(req, "Saved Wi-Fi cleared. The camera restarts and opens the HydroSense-Cam setup Wi-Fi.");
  delay(500);
  WiFiManager wm;
  wm.resetSettings();
  ESP.restart();
  return ESP_OK;
}

void startServers() {
  httpd_config_t config = HTTPD_DEFAULT_CONFIG();
  config.max_uri_handlers = 8;
  httpd_uri_t pages[] = {
    {"/", HTTP_GET, indexHandler, NULL},
    {"/capture", HTTP_GET, captureHandler, NULL},
    {"/status", HTTP_GET, statusHandler, NULL},
    {"/control", HTTP_GET, controlHandler, NULL},
    {"/forget-wifi", HTTP_GET, forgetWifiHandler, NULL},
  };
  if (httpd_start(&webServer, &config) == ESP_OK) {
    for (auto& p : pages) httpd_register_uri_handler(webServer, &p);
  }
  config.server_port = 81;
  config.ctrl_port += 1;
  httpd_uri_t stream = {"/stream", HTTP_GET, streamHandler, NULL};
  if (httpd_start(&streamServer, &config) == ESP_OK) {
    httpd_register_uri_handler(streamServer, &stream);
  }
}

// ---------------------------------------------------------------- website upload
// One photo every UPLOAD_EVERY_MS, counted from the start of the last one (not after it, which added the
// upload time on top). The secure connection stays open between photos: a new TLS handshake per photo
// took 1-2 s by itself.
void uploadTask(void*) {
  String url = String(SERVER) + "?systemId=" + SYSTEM_ID + "&key=" + CAMERA_KEY;
  WiFiClientSecure client;
  client.setInsecure();  // simple setup: skip certificate check
  HTTPClient http;
  http.setReuse(true);
  http.setTimeout(8000);
  TickType_t next = xTaskGetTickCount();
  for (;;) {
    vTaskDelayUntil(&next, pdMS_TO_TICKS(UPLOAD_EVERY_MS));
    if (WiFi.status() != WL_CONNECTED) { next = xTaskGetTickCount(); continue; }
    camera_fb_t* fb = esp_camera_fb_get();
    if (!fb) continue;
    if (http.begin(client, url)) {
      http.addHeader("Content-Type", "image/jpeg");
      int code = http.POST(fb->buf, fb->len);
      lastUploadCode = code;
      if (code == 200) lastUploadOk = millis();
      else {
        Serial.printf("Website upload failed: %d\n", code);
        client.stop();  // start a fresh connection next time
      }
      http.end();
    }
    esp_camera_fb_return(fb);
    // A slow upload made us late: don't fire a burst to catch up, just carry on from now
    if ((int32_t)(xTaskGetTickCount() - next) > (int32_t)pdMS_TO_TICKS(UPLOAD_EVERY_MS)) next = xTaskGetTickCount();
  }
}

// ---------------------------------------------------------------- setup
void setup() {
  Serial.begin(115200);
  Serial.println("\nHydroSense ESP32-CAM starting");

  ledcAttach(FLASH_LED_PIN, 5000, 8);
  setFlash(0);

  if (!startCamera()) {
    Serial.println("Camera init failed. Restarting...");
    delay(2000);
    ESP.restart();
  }

  WiFi.mode(WIFI_STA);
  WiFi.setSleep(false);
  // Less transmit power = smaller current spikes = less red static in the picture (the hotspot is nearby)
  WiFi.setTxPower(WIFI_POWER_11dBm);
  WiFi.setHostname("hydrasense-cam");

  // 1) default network, 2) networks saved by the setup page, 3) setup page
  bool ok = false;
  // Show what the camera can see (it only sees 2.4 GHz networks)
  int found = WiFi.scanNetworks();
  Serial.printf("Wi-Fi networks seen: %d\n", found);
  for (int i = 0; i < found; i++)
    Serial.printf("  %s  (signal %d, channel %d)\n", WiFi.SSID(i).c_str(), WiFi.RSSI(i), WiFi.channel(i));
  const char* nets[][2] = {{WIFI_SSID, WIFI_PASSWORD}, {WIFI2_SSID, WIFI2_PASSWORD}};
  for (auto& n : nets) {
    if (ok || !strncmp(n[0], "YOUR_WIFI", 9)) continue;
    if (ONLY_FIRST_NETWORK && n[0] != WIFI_SSID) continue;
    bool seen = false;
    for (int i = 0; i < found; i++) seen |= WiFi.SSID(i) == n[0];
    if (!seen) { Serial.printf("%s not in range\n", n[0]); continue; }
    Serial.printf("Trying %s", n[0]);
    WiFi.begin(n[0], n[1]);
    for (int i = 0; i < 30 && WiFi.status() != WL_CONNECTED; i++) { delay(500); Serial.print("."); }
    ok = WiFi.status() == WL_CONNECTED;
    Serial.println(ok ? " connected" : " failed (wrong password?)");
  }
  if (!ok && ONLY_FIRST_NETWORK) {
    Serial.printf("Waiting for %s (only network allowed). Retrying in 15 s...\n", WIFI_SSID);
    delay(15000);
    ESP.restart();
  }
  if (!ok) {
    WiFiManager wm;
    wm.setConfigPortalTimeout(300);  // 5 min, then restart and try again
    wm.setConnectTimeout(15);
    wm.setTitle("HydroSense Camera Wi-Fi");
    Serial.println("Opening setup Wi-Fi HydroSense-Cam (password hydrosense) if no saved network is found");
    if (!wm.autoConnect("HydroSense-Cam", "hydrosense")) {
      Serial.println("No Wi-Fi set up. Restarting...");
      delay(1000);
      ESP.restart();
    }
  }
  if (MDNS.begin("hydrasense-cam")) MDNS.addService("http", "tcp", 80);
  Serial.printf("\nReady! Open http://%s/ or http://hydrasense-cam.local/\n", WiFi.localIP().toString().c_str());

  startServers();

  if (strcmp(CAMERA_KEY, "PASTE_CAMERA_KEY_HERE")) {
    xTaskCreatePinnedToCore(uploadTask, "upload", 8192, NULL, 1, NULL, 0);
  } else {
    Serial.println("No camera key set: website upload is off.");
  }
}

void loop() {
  // Reconnect if Wi-Fi drops
  static unsigned long lastCheck = 0;
  if (millis() - lastCheck > 10000) {
    lastCheck = millis();
    static int down = 0;
    if (WiFi.status() != WL_CONNECTED) {
      WiFi.reconnect();
      if (++down >= 6) ESP.restart();  // 1 min offline: restart, which retries all networks / setup page
    } else down = 0;
  }
  delay(100);
}
