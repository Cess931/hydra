// HydroSense water sensors - ESP32 DevKit
//   pH board (PH-4502C)  Po -> D35, V+ -> 3V3, G -> GND
//   DS18B20 adapter      DAT -> D4, VCC -> 3V3, GND -> GND  (adapter has its own pull-up)
//   TDS/EC board (analog) A -> D32, + -> 3V3, - -> GND
//   Ultrasonic HC-SR04   VCC -> VIN (5V), TRIG -> D5, GND -> GND,
//                        ECHO -> 1k -> D18, and D18 -> 2k -> GND  (ECHO is 5 V: never wire it straight to D18)
//   Refill pump (XY-MOS MOSFET module)
//                        TRIG/PWM -> D26, signal GND -> ESP32 GND
//                        VIN+ / VIN- -> the pump's own power supply (not the ESP32's 3V3 or VIN)
//                        OUT+ / OUT- -> pump + / pump -, with a diode across the pump (stripe to +)
// Sends { ph, temp, ec, phVoltage, ecVoltage, waterLevel, waterDistance, pump, pumpNote } to the HydroSense site every 1 s.
//
// Automatic refill: every time the water is Low, Very low or Out of range (5.5 cm or more below the sensor on the
// dashboard) for 3 s, the pump runs until the water is back to 3.5 cm (inside Good, 3-5 cm), however long that
// takes while the water keeps rising. Safety: it stops if the sensor gives no reading at all for 15 s, if the
// water doesn't rise 1 cm in 90 s (empty supply, blocked hose, or a wrong reading such as the sensor seeing the
// floor; then rests 1 min), or after 15 min. After 3 failed refills in a row it stays off until 'pump auto' or a restart.
//
// Calibration is stored in the ESP32 flash (survives power loss).
// Calibrate from Serial Monitor (115200, "Newline"):
//   cal7  -> probe in pH 7 buffer, saves current voltage as pH 7
//   cal4  -> probe in pH 4 buffer, saves the acid-side slope (below pH 7)
//   cal10 -> probe in pH 10 buffer, saves the alkaline-side slope (above pH 7)
//            Do cal7 first. With only cal4 (or only cal10) that one slope is used on both sides.
//   tref 24.8 -> water temp from a trusted thermometer; saves the offset
//   toff 0    -> set the temperature offset directly (e.g. toff -0.3)
//   ecal 1413  -> TDS probe in a known EC solution (uS/cm at 25 C); saves the correction factor
//   tank 40 5  -> water level: cm from sensor to the water when empty, then when full (tank 0 0 clears it)
//   sonic -> test the ultrasonic sensor and say what is wrong with it
//   refill 5.5 3.5 -> pump starts at 5.5 cm from the sensor and stops at 3.5 cm (saved)
//   pump auto  -> automatic refill on (also clears a safety lock)
//   pump off   -> automatic refill off (saved)
//   pump test 3 -> run the pump for 3 s (1-10) to check the wiring
//   show  -> print calibration
//   reset -> back to defaults
//
// Libraries: OneWire, DallasTemperature. Board: ESP32 Dev Module.
// Wi-Fi name, password and device key: copy secrets.example.h to secrets.h and fill it in there (git ignores secrets.h).

#include <WiFi.h>
#include <HTTPClient.h>
#include <WiFiClientSecure.h>
#include <Preferences.h>
#include <OneWire.h>
#include <DallasTemperature.h>

#if __has_include("secrets.h")
#include "secrets.h"
#else
#include "secrets.example.h"  // placeholders only: the sensors can be tested over USB, but nothing is uploaded
#endif
const char* SYSTEM_ID     = "HS-4FBDF4";
const char* SITE          = "https://hydra-five-blue.vercel.app";

const int PH_PIN   = 35;
const int TEMP_PIN = 4;
const int EC_PIN   = 32;
const int TRIG_PIN = 5;
const int ECHO_PIN = 18;
const int PUMP_PIN = 26;   // XY-MOS TRIG/PWM: HIGH = pump on
const unsigned long SEND_EVERY_MS = 1000;  // read + upload pH, temperature and EC every second

// Automatic refill. Distances are cm from the ultrasonic sensor down to the water (bigger = less water),
// the same scale the dashboard grades: under 3 Too full, 3-5 Good, 6-8 Low, 9+ Very low.
// Tank: 8 in (20.32 cm) tall, sensor at the rim pointing down; water may go up to 6.5-7 in (2.5-3.8 cm from the
// sensor). Good is 3-5 cm (chosen by the farm); the HC-SR04 can't read reliably closer than ~3 cm, so it stops at 3.5 cm.
const float TANK_HEIGHT_CM          = 20.32f; // water depth = TANK_HEIGHT_CM - distance
const float DEFAULT_REFILL_START_CM = 5.5f;   // "Low" starts here (the dashboard rounds 5.5 up to 6 cm)
const float DEFAULT_REFILL_STOP_CM  = 3.5f;   // inside Good (3-5 cm), ~6.6 in of water, clear of the sensor's ~3 cm blind zone
const float MAX_SENSIBLE_CM = 22.0f;          // farther than the tank floor = "Out of range" on the dashboard. The pump still refills;
                                             // if the reading is wrong (sensor sees the floor), the no-rise check stops it
const unsigned long PUMP_START_CONFIRM_MS = 3000;          // low for 3 s in a row first, so one splash doesn't start it
const unsigned long PUMP_NO_RISE_MS       = 90000;         // water not rising 1 cm in 90 s = empty supply, blocked hose or dead pump
const float         PUMP_RISE_CM          = 1.0f;
const unsigned long PUMP_MAX_RUN_MS       = 15UL * 60000;  // absolute limit for one refill, even if it is still rising slowly
const unsigned long PUMP_PAUSE_MS         = 60000;         // after a failed refill only: 1 min off so a dry pump can cool
const unsigned long PUMP_NO_LEVEL_STOP_MS = 15000;         // stop if the level reading is lost this long while pumping (splashes skip a few)
const int PUMP_MAX_TIMEOUTS = 3;                           // this many too-long runs in a row: stay off until 'pump auto'

// Defaults for PH-4502C powered from 3V3 (about 1.43 V in neutral water)
const float DEFAULT_PH7_V  = 1.43f;
const float DEFAULT_SLOPE  = -5.70f;  // pH change per volt

Preferences prefs;
float ph7Voltage = DEFAULT_PH7_V;
float slopeAcid  = DEFAULT_SLOPE;  // pH per volt below pH 7 (from cal4)
float slopeBase  = DEFAULT_SLOPE;  // pH per volt above pH 7 (from cal10)
float tempOffset = 0.0f;   // added to every DS18B20 reading
float ecFactor   = 1.0f;   // EC correction from 'ecal'
float tankEmpty  = 0, tankFull = 0;  // cm from sensor to water, from 'tank'
float refillStart = DEFAULT_REFILL_START_CM, refillStop = DEFAULT_REFILL_STOP_CM;  // from 'refill'
bool  pumpAuto    = true;                // from 'pump auto' / 'pump off'
float lastTemp   = NAN;    // smoothed value
float rawTemp    = NAN;    // last raw median

OneWire oneWire(TEMP_PIN);
DallasTemperature tempSensor(&oneWire);
int tempCount = 0;

// Samples 2 ms apart, drop the lowest and highest 20%, average the middle 60%
float readVolts(int pin, int N) {
  uint16_t s[100];
  N = constrain(N, 5, 100);
  const int cut = N / 5;
  for (int i = 0; i < N; i++) {
    s[i] = analogReadMilliVolts(pin);  // uses the chip's factory ADC calibration
    delayMicroseconds(2000);
  }
  for (int i = 1; i < N; i++)
    for (int j = i; j > 0 && s[j - 1] > s[j]; j--) { uint16_t t = s[j]; s[j] = s[j - 1]; s[j - 1] = t; }
  uint32_t sum = 0;
  for (int i = cut; i < N - cut; i++) sum += s[i];
  return (sum / float(N - 2 * cut)) / 1000.0f;
}
float readPhVoltage() { return readVolts(PH_PIN, 100); }  // ~0.2 s

// Last 15 readings (one per second). The median ignores spikes from loose contacts, pumps or moving a probe.
struct Window {
  float v[15];
  int n = 0, next = 0;
  void clear() { n = next = 0; }
  void add(float x) { v[next] = x; next = (next + 1) % 15; if (n < 15) n++; }
  int sorted(float* a, int last) {  // the newest 'last' readings, in order of size
    int k = min(last, n);
    for (int i = 0; i < k; i++) a[i] = v[(next - 1 - i + 15) % 15];
    for (int i = 1; i < k; i++)
      for (int j = i; j > 0 && a[j - 1] > a[j]; j--) { float t = a[j]; a[j] = a[j - 1]; a[j - 1] = t; }
    return k;
  }
  float median(int last) { float a[15]; int k = sorted(a, last); return k ? a[k / 2] : NAN; }
  float spread() { float a[15]; int k = sorted(a, 15); return k < 15 ? NAN : a[12] - a[2]; }  // ignores 2 spikes each side
};
Window phWindow, ecWindow, levelWindow;

// Echo time (there and back) to cm. Sound is faster in warm air; assumes the air is about as warm as the water.
float echoToCm(unsigned long us, float tempC) {
  float t = isnan(tempC) ? 25.0f : constrain(tempC, 0.0f, 60.0f);
  return us * (331.3f + 0.606f * t) / 20000.0f;
}

// HC-SR04: distance to the water in cm, or NAN when there is no echo. At most ~25 ms.
float readDistance(float tempC) {
  digitalWrite(TRIG_PIN, LOW);
  delayMicroseconds(3);
  digitalWrite(TRIG_PIN, HIGH);
  delayMicroseconds(10);
  digitalWrite(TRIG_PIN, LOW);
  float cm = echoToCm(pulseIn(ECHO_PIN, HIGH, 25000), tempC);
  return cm >= 2 && cm <= 400 ? cm : NAN;
}

// 'sonic' command: 10 test pings. Tells apart a wiring fault (ECHO never answers) from a missing echo (bad aim).
void testSonic() {
  int silent = 0, stuck = 0, noEcho = 0, good = 0;
  float lo = 999, hi = 0;
  Serial.println("Ultrasonic test: TRIG D5, ECHO D18");
  for (int i = 1; i <= 10; i++) {
    delay(250);  // without an echo some sensors hold ECHO high for up to 200 ms
    Serial.printf("  ping %d: ", i);
    if (digitalRead(ECHO_PIN)) { stuck++; Serial.println("ECHO is already HIGH"); continue; }
    digitalWrite(TRIG_PIN, HIGH);
    delayMicroseconds(10);
    digitalWrite(TRIG_PIN, LOW);
    unsigned long t0 = micros();
    while (!digitalRead(ECHO_PIN) && micros() - t0 < 5000) {}
    if (!digitalRead(ECHO_PIN)) { silent++; Serial.println("no answer"); continue; }
    unsigned long t1 = micros();
    while (digitalRead(ECHO_PIN) && micros() - t1 < 25000) {}
    float cm = echoToCm(micros() - t1, lastTemp);
    if (digitalRead(ECHO_PIN) || cm < 2 || cm > 400) { noEcho++; Serial.println("sensor answers, but no valid echo"); continue; }
    good++;
    lo = min(lo, cm);
    hi = max(hi, cm);
    Serial.printf("%.1f cm\n", cm);
  }
  if (good >= 8 && hi - lo <= 3) Serial.printf("Result: steady at %.1f-%.1f cm. Compare it with a ruler\n", lo, hi);
  else if (good >= 8) Serial.printf("Result: wiring OK, but readings jump (%.1f-%.1f cm). Aim it straight at one flat surface\n", lo, hi);
  else if (silent >= 5) Serial.println("Result: sensor does not answer. Check VCC -> VIN (5V), GND, TRIG -> D5, and ECHO -> 1k -> D18 with 2k from D18 to GND");
  else if (stuck >= 5) Serial.println("Result: ECHO stays HIGH. Check GND, that TRIG and ECHO are not swapped, and the 2k from D18 to GND");
  else if (noEcho >= 5) Serial.println("Result: wiring answers, but no echo. Point it straight at a flat surface 5-200 cm away");
  else Serial.println("Result: unsteady. Check for loose wires, and keep the sensor still and away from the tank walls");
}

// Analog TDS board (Gravity / TDS Meter V1.0): standard curve, compensated to 25 C. Returns uS/cm.
float toEc(float v, float tempC) {
  float t = isnan(tempC) ? 25.0f : constrain(tempC, 0.0f, 60.0f);
  float c = v / (1.0f + 0.02f * (t - 25.0f));
  return ((133.42f * c - 255.86f) * c + 857.39f) * c;
}
// The ESP32 cannot measure below ~0.14 V (dry probe or loose wire); the board's own maximum is 2.3 V
bool ecVoltageOk(float v) { return v > 0.17f && v < 2.45f; }


// pH electrode slope follows the Nernst equation: -59.16 mV/pH at 25 C, scaled by absolute temperature.
// The slopes are calibrated at 25 C; correct them for the real water temperature from the DS18B20.
// Acid water gives a higher voltage than pH 7 on this board, so v > ph7Voltage uses the acid-side slope.
float toPh(float v, float tempC) {
  float t = isnan(tempC) ? 25.0f : constrain(tempC, 0.0f, 60.0f);
  float slope = (v > ph7Voltage ? slopeAcid : slopeBase) * (298.15f / (t + 273.15f));
  return constrain(7.0f + (v - ph7Voltage) * slope, 0.0f, 14.0f);
}

// The PH-4502C output wanders +-0.1 V; average over ~1 minute (60 readings x 1 s),
// but follow a real change (>0.25 V jump that lasts ~4 s) straight away.
float smoothV = NAN;
float smoothPhVoltage(float v) {
  if (isnan(smoothV) || fabs(v - smoothV) > 0.25f) smoothV = v;
  else smoothV += (v - smoothV) / 60.0f;
  return smoothV;
}

void loadCalibration() {
  prefs.begin("hydra", false);
  ph7Voltage = prefs.getFloat("ph7v", DEFAULT_PH7_V);
  float oldSlope = prefs.getFloat("slope", DEFAULT_SLOPE);  // single slope saved by older firmware
  slopeAcid  = prefs.getFloat("slopeA", oldSlope);
  slopeBase  = prefs.getFloat("slopeB", oldSlope);
  tempOffset = prefs.getFloat("toff", 0.0f);
  ecFactor   = prefs.getFloat("eck", 1.0f);
  tankEmpty  = prefs.getFloat("tempty", 0);
  tankFull   = prefs.getFloat("tfull", 0);
  refillStart = prefs.getFloat("rstart4", DEFAULT_REFILL_START_CM);
  refillStop  = prefs.getFloat("rstop4", DEFAULT_REFILL_STOP_CM);
  pumpAuto    = prefs.getBool("pauto2", true);
}

// ---------- Automatic refill pump (XY-MOS on D26) ----------
bool pumpOn = false;
unsigned long pumpChanged = 0;   // millis() of the last on/off (0 = not since boot)
unsigned long lowSince = 0;      // when the water was first seen low (0 = not low)
unsigned long noLevelSince = 0;  // when the level reading was lost while pumping
unsigned long pausedUntil = 0;   // after a too-long run (0 = not paused)
unsigned long testUntil = 0;     // 'pump test' end time (0 = no test)
int timeouts = 0;                // failed refills in a row
float bestDist = 0;              // lowest distance (= most water) reached in this refill
unsigned long lastRise = 0;      // when the water last rose by PUMP_RISE_CM
const char* pumpNote = "starting";

void setPump(bool on, const char* why) {
  if (on == pumpOn) return;
  digitalWrite(PUMP_PIN, on ? HIGH : LOW);
  pumpOn = on;
  pumpChanged = millis();
  Serial.printf("PUMP %s: %s\n", on ? "ON" : "OFF", why);
}

// Called once a second with the smoothed distance to the water (NAN = no reading)
void updatePump(float dist, unsigned long now) {
  if (testUntil) {
    if ((long)(testUntil - now) > 0) { setPump(true, "test run"); pumpNote = "test run"; return; }
    testUntil = 0;
    setPump(false, "test finished");
  }
  if (!pumpAuto) {
    setPump(false, "automatic refill is off");
    if (timeouts < PUMP_MAX_TIMEOUTS) pumpNote = "off (send 'pump auto')";
    return;
  }
  bool haveLevel = !isnan(dist);  // any echo counts, Out of range (over 50 cm) included: only no echo at all is "no reading"

  if (pumpOn) {
    if (!haveLevel) {
      if (!noLevelSince) noLevelSince = now;
      if (now - noLevelSince >= PUMP_NO_LEVEL_STOP_MS) { setPump(false, "lost the water level reading"); pumpNote = "stopped: no level reading"; }
      return;
    }
    noLevelSince = 0;
    if (dist <= refillStop) {
      timeouts = 0;
      setPump(false, "water is back at the optimal level");
      pumpNote = "refilled";
      return;
    }
    // Keep filling while the water keeps rising; give up only when it stops rising (or after 15 min)
    if (dist <= bestDist - PUMP_RISE_CM) { bestDist = dist; lastRise = now; }
    bool stuck = now - lastRise >= PUMP_NO_RISE_MS;
    if (stuck || now - pumpChanged >= PUMP_MAX_RUN_MS) {
      setPump(false, stuck ? "water stopped rising (empty supply or blocked hose?)" : "ran 15 min without reaching the optimal level");
      if (++timeouts >= PUMP_MAX_TIMEOUTS) {
        pumpAuto = false;  // not saved: a restart clears the lock
        pumpNote = "LOCKED: check the supply, hose and pump, then send 'pump auto'";
        Serial.println("Pump locked after 3 failed refills. Check the water supply, hose and pump, then send 'pump auto'");
      } else {
        pausedUntil = now + PUMP_PAUSE_MS;
        if (!pausedUntil) pausedUntil = 1;
        pumpNote = "paused 1 min: water was not rising";
      }
    }
    return;
  }

  // Pump is off: should it start?
  noLevelSince = 0;
  if (pausedUntil && (long)(pausedUntil - now) <= 0) pausedUntil = 0;  // pause is over
  if (!haveLevel || dist < refillStart) {
    lowSince = 0;
    if (!pausedUntil) pumpNote = haveLevel ? "level ok" : "no level reading";
    return;
  }
  if (pausedUntil) return;  // still paused after a too-long run
  // Otherwise: every time the water is below the threshold, refill (no waiting after the last refill)
  if (!lowSince) lowSince = now;
  if (now - lowSince < PUMP_START_CONFIRM_MS) { pumpNote = "low, confirming"; return; }
  lowSince = 0;
  bestDist = dist;
  lastRise = now;
  setPump(true, "water level low");
  pumpNote = "refilling";
}

// DS18B20 at 12-bit (0.0625 C steps) needs 750 ms per conversion, so it runs in the background:
// each loop reads the conversion started one second earlier and starts the next one.
// Drops glitches, smooths over ~10 s, follows a real jump straight away.
bool tempPending = false;
bool readTemp(float& out) {
  float t = tempPending ? tempSensor.getTempCByIndex(0) : NAN;
  tempSensor.requestTemperatures();  // non-blocking (setWaitForConversion(false))
  tempPending = true;
  if (!(t > -50 && t < 85 && t != 85.0f)) return false;  // -127 = not connected, 85 = power-on glitch
  rawTemp = t;
  t += tempOffset;
  if (isnan(lastTemp) || fabs(t - lastTemp) > 3.0f) lastTemp = t;  // first reading or real jump
  else lastTemp = lastTemp * 0.9f + t * 0.1f;
  out = lastTemp;
  return true;
}

void showCalibration() {
  Serial.printf("Calibration: pH7 = %.3f V, slope acid %.3f / alkaline %.3f pH/V, temp offset = %+.2f C, EC factor = %.3f, tank empty %.1f cm / full %.1f cm\n", ph7Voltage, slopeAcid, slopeBase, tempOffset, ecFactor, tankEmpty, tankFull);
  Serial.printf("Refill pump (D26): %s, starts at %.1f cm, stops at %.1f cm\n", pumpAuto ? "automatic" : "OFF", refillStart, refillStop);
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
  if (cmd == "sonic") { testSonic(); return; }
  if (cmd.startsWith("refill ")) {
    float s = 0, e = 0;
    bool ok = sscanf(cmd.c_str(), "refill %f %f", &s, &e) == 2 && e >= 3 && s >= e + 1.5f && s <= MAX_SENSIBLE_CM;
    if (!ok) { Serial.println("Use: refill <start cm> <stop cm>, e.g. refill 9 6 (start must be at least 2 cm bigger; stop 4 cm or more)"); return; }
    refillStart = s;
    refillStop = e;
    prefs.putFloat("rstart4", s);
    prefs.putFloat("rstop4", e);
    showCalibration();
    return;
  }
  if (cmd == "pump auto") {
    pumpAuto = true;
    timeouts = 0;
    pausedUntil = 0;
    prefs.putBool("pauto2", true);
    pumpNote = "level ok";
    showCalibration();
    return;
  }
  if (cmd == "pump off") {
    pumpAuto = false;
    testUntil = 0;
    prefs.putBool("pauto2", false);
    setPump(false, "turned off from Serial");
    showCalibration();
    return;
  }
  if (cmd.startsWith("pump test")) {
    int secs = cmd.length() > 10 ? cmd.substring(10).toInt() : 3;
    secs = constrain(secs, 1, 10);
    testUntil = millis() + secs * 1000UL;
    if (!testUntil) testUntil = 1;
    Serial.printf("Pump test: running %d s\n", secs);
    return;
  }
  if (cmd.startsWith("tank ")) {
    float e = 0, f = 0;
    bool ok = sscanf(cmd.c_str(), "tank %f %f", &e, &f) == 2 && ((e == 0 && f == 0) || (f >= 2 && e > f + 2 && e <= 400));
    if (!ok) { Serial.println("Use: tank <empty cm> <full cm>, e.g. tank 40 5 (empty must be the bigger number)"); return; }
    tankEmpty = e;
    tankFull = f;
    prefs.putFloat("tempty", e);
    prefs.putFloat("tfull", f);
    showCalibration();
    return;
  }
  if (cmd.startsWith("ecal ")) {
    float ref = cmd.substring(5).toFloat();  // uS/cm
    float ev = ecWindow.median(15), spread = ecWindow.spread();
    if (isnan(spread) || spread > 0.1f * ev) { Serial.println("EC is not steady yet - keep the probe still for 20 s, then try again"); return; }
    if (!ecVoltageOk(ev) || ref < 100 || ref > 5000) { Serial.println("EC: no valid reading, or the reference is not 100-5000 uS/cm"); return; }
    float k = ref / toEc(ev, lastTemp);
    if (k < 0.5f || k > 2.0f) { Serial.printf("EC factor %.2f is too far off - check the probe and solution\n", k); return; }
    ecFactor = k;
    prefs.putFloat("eck", ecFactor);
    showCalibration();
    return;
  }
  float v = phWindow.median(15);  // steady reading for calibration
  if (cmd.startsWith("cal")) {
    float spread = phWindow.spread();
    if (isnan(spread) || spread > 0.05f) { Serial.println("pH is not steady yet - keep the probe still for 20 s, then try again"); return; }
  }
  float tc = isnan(lastTemp) ? 25.0f : lastTemp;
  if (cmd == "cal4" || cmd == "cal10") v = ph7Voltage + (v - ph7Voltage) * 298.15f / (tc + 273.15f);  // store slope at 25 C
  smoothV = NAN;
  if (cmd == "cal7") {
    ph7Voltage = v;
    prefs.putFloat("ph7v", ph7Voltage);
    Serial.printf("Saved pH 7 at %.3f V\n", v);
  } else if (cmd == "cal4" || cmd == "cal10") {
    float target = cmd == "cal4" ? 4.0f : 10.0f;
    if (fabs(v - ph7Voltage) < 0.05f) { Serial.println("Voltage too close to pH 7 point - is the probe in the buffer?"); return; }
    float slope = (target - 7.0f) / (v - ph7Voltage);
    // A healthy probe gives about 59 mV per pH unit, i.e. roughly -17 pH/V on the electrode. The PH-4502C
    // amplifies that by about 3, so -3 to -10 pH/V is the believable range. Outside it: wrong buffer or a worn probe.
    if (slope > -3.0f || slope < -10.0f) {
      Serial.printf("Slope %.2f pH/V is not believable - check the buffer is pH %.0f, rinse the probe, redo cal7 then this\n", slope, target);
      return;
    }
    bool acid = target < 7.0f;
    bool otherSaved = prefs.isKey(acid ? "slopeB" : "slopeA");
    if (acid) { slopeAcid = slope; prefs.putFloat("slopeA", slope); if (!otherSaved) slopeBase = slope; }
    else      { slopeBase = slope; prefs.putFloat("slopeB", slope); if (!otherSaved) slopeAcid = slope; }
    Serial.printf("Saved pH %.0f at %.3f V (%s slope %.3f pH/V)%s\n", target, v, acid ? "acid" : "alkaline", slope,
                  otherSaved ? "" : " - also used for the other side until you calibrate it");
  } else if (cmd == "reset") {
    ph7Voltage = DEFAULT_PH7_V;
    slopeAcid = slopeBase = DEFAULT_SLOPE;
    tempOffset = 0;
    ecFactor = 1.0f;
    tankEmpty = tankFull = 0;
    refillStart = DEFAULT_REFILL_START_CM;
    refillStop = DEFAULT_REFILL_STOP_CM;
    pumpAuto = true;
    timeouts = 0;
    pausedUntil = 0;
    prefs.clear();
    Serial.println("Calibration reset");
  } else if (cmd != "show") {
    Serial.println("Commands: cal7, cal4, cal10, tref <C>, toff <C>, ecal <uS/cm>, tank <empty> <full>, sonic, refill <start> <stop>, pump auto, pump off, pump test <s>, show, reset");
    return;
  }
  showCalibration();
}

// Why the last Wi-Fi attempt failed, in words (set by the disconnect event)
volatile uint8_t wifiReason = 0;
const char* wifiReasonText(uint8_t r) {
  switch (r) {
    case 0: return "no answer";
    case 2: case 15: case 202: case 204: return "wrong password (or the hotspot uses WPA3 only)";
    case 201: return "network not found: is the hotspot on and 2.4 GHz?";
    case 200: return "signal lost";
    default: return "other";
  }
}

void connectWifi() {
  if (WiFi.status() == WL_CONNECTED) return;
  static bool eventsSet = false;
  if (!eventsSet) {
    WiFi.onEvent([](WiFiEvent_t, WiFiEventInfo_t info) { wifiReason = info.wifi_sta_disconnected.reason; },
                 ARDUINO_EVENT_WIFI_STA_DISCONNECTED);
    eventsSet = true;
  }
  Serial.printf("WiFi: connecting to %s", WIFI_SSID);
  WiFi.disconnect(true);  // stop any half-finished attempt first, or begin() is ignored ("cannot set config")
  delay(500);
  WiFi.mode(WIFI_STA);
  wifiReason = 0;  // after the reset's own "leaving" event
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  for (int i = 0; i < 40 && WiFi.status() != WL_CONNECTED; i++) {
    delay(500);
    Serial.print(".");
  }
  if (WiFi.status() == WL_CONNECTED) Serial.println(" ok " + WiFi.localIP().toString());
  else {
    Serial.printf(" failed: %s (reason %u)\n", wifiReasonText(wifiReason), wifiReason);
    // Can it even see the network? Prints signal strength and security for the matching name
    WiFi.disconnect(true);
    delay(200);
    int n = WiFi.scanNetworks();
    bool seen = false;
    for (int i = 0; i < n; i++) {
      if (WiFi.SSID(i) != WIFI_SSID) continue;
      seen = true;
      Serial.printf("WiFi: found it, signal %d dBm, channel %d, security %d (3=WPA2, 6=WPA3, 7=WPA2/WPA3)\n",
                    WiFi.RSSI(i), WiFi.channel(i), (int)WiFi.encryptionType(i));
    }
    if (!seen) Serial.printf("WiFi: not visible (%d networks seen). Open Settings > Personal Hotspot on the iPhone.\n", n);
    WiFi.scanDelete();
  }
}

// Uploads run in the background on core 0 so a slow request never delays the next measurement.
// One request takes about 0.9 s, so two uploaders share the queue to keep up with 1 reading/s.
struct Sample { float v, ph, temp, ecV, ec, dist, level;  // dist/level: NAN = none
                bool phOk, tempOk, ecOk; unsigned long at;
                bool pump; const char* pumpNote; };  // pumpNote always points at a fixed string literal
const int UPLOADERS = 2;
const unsigned long MAX_AGE_MS = 5000;  // the site stamps arrival time, so never send old readings as new
QueueHandle_t samples;

void uploadTask(void* arg) {
  const int id = (int)(intptr_t)arg;
  // Keep the HTTPS connection open between uploads: a new TLS handshake each time is too slow
  WiFiClientSecure client;
  HTTPClient http;
  client.setInsecure();
  http.setReuse(true);
  http.setTimeout(3000);
  const String url = String(SITE) + "/api/sensor-data?systemId=" + SYSTEM_ID + "&key=" + DEVICE_KEY;
  for (;;) {
    if (WiFi.status() != WL_CONNECTED) {
      if (id == 0) connectWifi();  // only one task reconnects
      vTaskDelay(pdMS_TO_TICKS(500));
      continue;
    }
    Sample s;
    if (xQueueReceive(samples, &s, pdMS_TO_TICKS(1000)) != pdTRUE) continue;
    if (millis() - s.at > MAX_AGE_MS) continue;

    String body = "{\"phVoltage\":" + String(s.v, 3) + ",\"ecVoltage\":" + String(s.ecV, 3);
    if (s.phOk) body += ",\"ph\":" + String(s.ph, 2);
    if (s.tempOk) body += ",\"temp\":" + String(s.temp, 2);
    if (s.ecOk) body += ",\"ec\":" + String(s.ec, 2);
    if (!isnan(s.dist)) body += ",\"waterDistance\":" + String(s.dist, 1);
    if (!isnan(s.level)) body += ",\"waterLevel\":" + String(s.level, 0);
    body += String(",\"pump\":") + (s.pump ? "true" : "false") + ",\"pumpNote\":\"" + s.pumpNote + "\"";
    body += "}";
    if (http.begin(client, url)) {
      http.addHeader("Content-Type", "application/json");
      int code = http.POST(body);
      Serial.printf("upload: %d %s\n", code, code == 200 ? "" : http.getString().c_str());
      http.end();
    }
  }
}

void setup() {
  // Pump off first, before anything else, so it never runs while the board boots
  pinMode(PUMP_PIN, OUTPUT);
  digitalWrite(PUMP_PIN, LOW);
  Serial.begin(115200);
  Serial.setTimeout(50);
  delay(300);
  Serial.println("\nHydroSense sensors: pH D35, temp D4, EC D32, water level D5/D18, refill pump D26");
  analogSetPinAttenuation(PH_PIN, ADC_11db);
  analogSetPinAttenuation(EC_PIN, ADC_11db);
  pinMode(TRIG_PIN, OUTPUT);
  pinMode(ECHO_PIN, INPUT_PULLDOWN);  // reads 0 when nothing is connected
  loadCalibration();
  showCalibration();
  tempSensor.begin();
  tempSensor.setResolution(12);
  tempSensor.setWaitForConversion(false);
  tempCount = tempSensor.getDeviceCount();
  Serial.printf("DS18B20 found: %d%s\n", tempCount, tempCount ? "" : "  (check DAT->D4, VCC->3V3, GND)");
  connectWifi();
  samples = xQueueCreate(5, sizeof(Sample));
  for (int i = 0; i < UPLOADERS; i++)
    xTaskCreatePinnedToCore(uploadTask, "upload", 12288, (void*)(intptr_t)i, 1, nullptr, 0);
}

void loop() {
  handleSerial();

  // Fixed schedule: add exactly 1 s each time so delays never add up
  static unsigned long last = millis();
  if (millis() - last < SEND_EVERY_MS) { delay(1); return; }
  last += SEND_EVERY_MS;
  if (millis() - last >= SEND_EVERY_MS) last = millis();  // fell behind (e.g. calibrating): start again from now
  const unsigned long at = millis();

  if (!tempCount) {  // hot-plug retry
    tempSensor.begin();
    tempSensor.setResolution(12);
    tempSensor.setWaitForConversion(false);
    tempCount = tempSensor.getDeviceCount();
    tempPending = false;
  }
  float t = NAN;
  bool hadPending = tempPending;  // a conversion was started last loop, so a reading is due now
  bool tempOk = tempCount && readTemp(t);
  if (!tempOk && hadPending) tempCount = 0;  // sensor stopped answering: retry detection next loop

  // A bad sample (wire wobble, 0.14 V floor) is skipped and the last good value is held for up to
  // SENSOR_HOLD_S seconds, so the averages are not thrown away every time a contact flickers.
  // Only a longer loss reports "no reading" and starts the averages again.
  const int SENSOR_HOLD_S = 10;
  static int phMissed = 0, ecMissed = 0;

  float raw = readPhVoltage();
  bool phGood = raw > 0.17f && raw < 3.05f;  // 0.14 = no signal (the ESP32 reads no lower), 3.1 = input over range
  if (phGood) { phWindow.add(raw); phMissed = 0; }
  else if (++phMissed > SENSOR_HOLD_S) { phWindow.clear(); smoothV = NAN; }
  bool phOk = phWindow.n > 0 && (phGood || !isnan(smoothV));
  float v  = phOk ? (phGood ? smoothPhVoltage(phWindow.median(7)) : smoothV) : raw;
  float ph = toPh(v, tempOk ? t : NAN);

  // The pH board's offset trimmer sets about 1.43 V at pH 7 (3V3 supply). Hydroponic water (pH 5-7) sits near
  // 1.4-1.8 V. A steady reading near the ends means the trimmer is off or the probe is unplugged.
  static unsigned long phWarnAt = 0;
  if (phOk && phWindow.n == 15 && (v < 0.5f || v > 2.8f) && at - phWarnAt > 30000) {
    phWarnAt = at;
    Serial.printf("pH board output %.2f V is outside its normal range: check the probe is locked in the BNC socket, then do the "
                  "short test (unplug probe, short the BNC centre to its shell) and turn the trimmer nearest the socket until it reads about 1.43 V\n", v);
  }

  float ecRaw = readVolts(EC_PIN, 50);  // 0.1 s = whole cycles of 50 and 60 Hz mains hum
  bool ecGood = ecVoltageOk(ecRaw);
  if (ecGood) { ecWindow.add(ecRaw); ecMissed = 0; }
  else if (++ecMissed > SENSOR_HOLD_S) ecWindow.clear();
  bool ecOk = ecWindow.n > 0;
  float ecV = ecOk ? ecWindow.median(15) : ecRaw;
  float ec = toEc(ecV, tempOk ? t : NAN) * ecFactor / 1000.0f;  // mS/cm

  static int missed = 0;
  float d = readDistance(tempOk ? t : NAN);
  if (!isnan(d)) { levelWindow.add(d); missed = 0; }
  else if (++missed > 5) levelWindow.clear();  // a few lost echoes are normal (waves, splashes)
  float dist = levelWindow.n >= 3 ? levelWindow.median(5) : NAN;  // newest 5: follows a real change in ~3 s
  float level = !isnan(dist) && tankEmpty > tankFull ? constrain((tankEmpty - dist) / (tankEmpty - tankFull) * 100.0f, 0.0f, 100.0f) : NAN;
  updatePump(dist, at);

  Serial.printf("water=%s  pump=%s (%s)  ", isnan(dist) ? "no sensor" : (String(dist, 1) + " cm" + (isnan(level) ? "" : " " + String(level, 0) + "%")).c_str(),
                pumpOn ? "ON" : "off", pumpNote);
  Serial.printf("EC=%s (%.3f V)%s  ", ecOk ? String(ec, 2).c_str() : "no reading", ecRaw, ecOk && !ecGood ? " (holding: EC wire flickered)" : "");
  Serial.printf("V=%.3f (raw %.3f)  pH=%.2f%s  temp=%s\n", v, raw, ph, !phOk ? " (check pH wiring)" : !phGood ? " (holding: pH wire flickered)" : "",
                tempOk ? String(t, 2).c_str() : "no sensor");

  if (!phOk && !tempOk && !ecOk && isnan(dist)) return;
  Sample s = { v, ph, t, ecV, ec, dist, level, phOk, tempOk, ecOk, at, pumpOn, pumpNote };
  if (xQueueSend(samples, &s, 0) != pdTRUE) {  // full (no Wi-Fi): drop the oldest reading
    Sample old;
    xQueueReceive(samples, &old, 0);
    xQueueSend(samples, &s, 0);
  }
}
