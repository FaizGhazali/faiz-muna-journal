# Bedroom sensor for Faiz and Muna

The journal accepts a sleep rating from each person even when the sensor is offline. Use **Grow → Health → Baseline → Check in** and rate the night on the day you woke up.

## One-time setup

1. Deploy the journal's updated Firestore rules before publishing the web app. The old rules reject sleepQuality. The hosting workflow does not publish the rules. Run `npx firebase deploy --only firestore:rules` from the project root using the journal project, then release hosting through the existing workflow.
2. In Firebase Authentication, create a separate email/password user for the ESP32. Use a unique password and copy its UID. Never put a family login on the board.
3. In Firestore, create the document `config/bedroom` with one string field `uid` equal to that device UID. This grants the device permission to write room readings. Remove the document and disable the account to revoke it.
4. With power disconnected, connect the SHT31 breakout to a classic ESP32 DevKit with 3V3, GND, SDA on GPIO21 and SCL on GPIO22. The sketch assumes address 0x44. Check your board markings before connecting power. Other variants may need different pins and a different board target in `platformio.ini`.
5. Copy `include/secrets.example.h` to `include/secrets.h`. Set your Wi-Fi details, the project's web API key and the device email and password. Keep that file and compiled firmware private. Builds without this file use placeholders for compilation only.
6. In this directory run `pio run -t upload` with the ESP32 connected by USB, then `pio device monitor` at 115200 baud. From the project root on this workstation the build command is `.\.pioenv\Scripts\pio.exe run -d sensor`. Add `-t upload` to flash.
7. Allow up to ten minutes for clock sync and the first complete upload. Look for HTTP 200 on serial and a recent humidity and temperature on Today. For 401 check the device login, for 403 check the provisioned UID and deployed rules. If App Check enforcement is enabled later, the device will need a supported authentication bridge.

## How the journal counts nights

The board takes a reading each minute after time sync. Each five-minute interval with at least three valid readings produces a mean humidity and temperature. Failed uploads are retried from a 24-hour RAM queue. Power loss clears unsent readings.

Each `roomNights/YYYY-MM-DD` covers 7 am the previous day through 7 am on the named date in Malaysia. Its samples map contains s0 through s287 as pairs of relative humidity in percent and temperature in °C. The device patches one slot at a time. The app calculates overnight means and ranges from slots s180–s287 (10 pm to 7 am), leaving gaps visible. The ranges are of five-minute means.

**Dearly → Daily check-in → Weekly reflection → Sleep & environment** uses the last 90 days. Each person's averages appear after 30 matched nights with at least 87 of 108 intervals and a rating. A shared bedroom is assumed. Nights away from home and different bedtimes can affect the comparison. This view describes associations only.
