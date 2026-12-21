#include <Arduino.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <ArduinoJson.h>
#include <Adafruit_SHT31.h>
#include "roots.h"
#if __has_include("secrets.h")
#include "secrets.h"
#else
#include "secrets.example.h"
#endif

Adafruit_SHT31 sht;
String token;
time_t expires;
const char *base = "https://firestore.googleapis.com/v1/projects/faiz-muna-journal-c43ab/databases/(default)/documents/roomNights/";

struct Reading { time_t bucket; float rh, temp; };
Reading queueData[288];
int first, pending;

bool signIn() {
  WiFiClientSecure client;
  client.setCACert(roots);
  HTTPClient http;
  http.begin(client, "https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=" FIREBASE_KEY);
  http.addHeader("Content-Type", "application/json");
  JsonDocument data;
  data["email"] = SENSOR_EMAIL;
  data["password"] = SENSOR_PASSWORD;
  data["returnSecureToken"] = true;
  String body;
  serializeJson(data, body);
  int code = http.POST(body);
  if (code == 200 && !deserializeJson(data, http.getString())) {
    token = data["idToken"] | "";
    expires = time(nullptr) + 3300;
  } else {
    Serial.printf("Device sign-in failed (%d)\n", code);
    token = "";
  }
  http.end();
  return token.length() > 0;
}

bool upload(const Reading &r) {
  if ((!token.length() || time(nullptr) >= expires) && !signIn()) return false;
  // MYT is UTC+8. A day's slots start at 07:00 MYT (23:00 UTC).
  time_t start = r.bucket * 300;
  int slot = ((start + 3600) % 86400) / 300;
  time_t wake = start + 3600 + 86400;
  struct tm day;
  gmtime_r(&wake, &day);
  char date[11];
  strftime(date, sizeof date, "%Y-%m-%d", &day);
  String key = "s" + String(slot);
  String url = String(base) + date + "?updateMask.fieldPaths=date&updateMask.fieldPaths=samples." + key + "&mask.fieldPaths=date";
  JsonDocument data;
  data["fields"]["date"]["stringValue"] = date;
  auto values = data["fields"]["samples"]["mapValue"]["fields"][key]["arrayValue"]["values"].to<JsonArray>();
  values.add<JsonObject>()["doubleValue"] = r.rh;
  values.add<JsonObject>()["doubleValue"] = r.temp;
  String body;
  serializeJson(data, body);
  WiFiClientSecure client;
  client.setCACert(roots);
  HTTPClient http;
  http.begin(client, url);
  http.addHeader("Content-Type", "application/json");
  http.addHeader("Authorization", "Bearer " + token);
  int code = http.sendRequest("PATCH", body);
  http.end();
  if (code == 401) token = "";
  Serial.printf("%s %s upload HTTP %d\n", date, key.c_str(), code);
  return code == 200;
}

void setup() {
  Serial.begin(115200);
  Wire.begin(21, 22);
  while (!sht.begin(0x44)) {
    Serial.println("Waiting for SHT31 at 0x44");
    delay(5000);
  }
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  WiFi.begin(WIFI_NAME, WIFI_PASSWORD);
  configTime(0, 0, "pool.ntp.org", "time.google.com");
}

void loop() {
  static time_t minute = 0, bucket = 0, retry = 0;
  static float humidity = 0, temp = 0;
  static int count = 0;
  time_t now = time(nullptr);
  if (now < 1700000000) { delay(1000); return; }
  if (now / 60 != minute) {
    minute = now / 60;
    if (now / 300 != bucket) {
      if (count >= 3) {
        if (pending == 288) { first = (first + 1) % 288; pending--; }
        queueData[(first + pending) % 288] = {bucket, humidity / count, temp / count};
        pending++;
      }
      count = 0;
      humidity = temp = 0;
      bucket = now / 300;
    }
    float c, rh;
    if (sht.readBoth(&c, &rh) && isfinite(c) && isfinite(rh) && rh >= 0 && rh <= 100 && c >= -40 && c <= 125) {
      humidity += rh;
      temp += c;
      count++;
    } else Serial.println("Invalid SHT31 sample");
  }
  if (pending && WiFi.status() == WL_CONNECTED && now >= retry) {
    if (upload(queueData[first])) {
      first = (first + 1) % 288;
      pending--;
      retry = now + 2;
    } else retry = now + 60;
  }
  delay(250);
}
