# BLEUUBOARD 4D: building and publishing the Android app

The web app in `../v2` is the only source. Every build bundles it into the APK for offline use, so never copy web files into this folder.

## Set up once
1. Install the web libraries: `npm ci --prefix web`
2. Copy `keystore.properties.example` to `keystore.properties` and fill in the signing details. Git ignores this file and the key. Keep a backup of both outside this repo.

## Check and build
Run these from the `android` folder:

1. Save and reload tests: `npm test --prefix web`
2. Test build: `.\gradlew.bat assembleDebug`
3. Device tests, with one emulator or phone connected: `node web\test\device.mjs app\build\outputs\apk\debug\app-debug.apk`
4. Signed bundle for Play: `.\gradlew.bat bundleRelease`, which writes `app\build\outputs\bundle\release\app-release.aab`

Raise `versionCode` in `app/build.gradle.kts` before each upload. Play rejects a number it has already seen.

## Before the first upload
- Put the privacy policy online and check it against the features in this version. `PRIVACY_POLICY.md` and `DATA_SAFETY.md` are drafts and don't yet cover multiplayer, or the online services used by handwriting recognition, hand tracking, brand icons and word suggestions.
- Prepare a 512x512 icon, a 1024x500 feature graphic and phone screenshots.
- Start with **internal testing**, then closed testing. A personal account created after 13 November 2023 needs 12 testers for 14 days in a row before it can apply for production.
