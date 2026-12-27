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
- The privacy policy is live at https://navakanth1984.github.io/whiteboard-4d/privacy.html, and the app's guide links to it. After changing `PRIVACY_POLICY.md`, update its effective date, run `node build-policy-page.mjs privacy.html` in this folder, and commit the result to the `gh-pages` branch. Use `DATA_SAFETY.md` for the Play Console forms.
- Multiplayer and handwriting recognition have code but no button that opens them, so the policy leaves them out. If either becomes usable, update the policy first: multiplayer contacts PeerJS and Google servers and shows players' IP addresses to each other, and handwriting recognition downloads from jsDelivr.
- Upload the files in `graphics/`: `icon-512.png`, `feature-1024x500.png` and the five `phone-*.png` screenshots, in number order.
  - To remake them: start an emulator with the debug app installed, run `node screenshots.mjs setup ideas draw solar lesson timeline`, then `node screenshots.mjs restore` and `python build-graphics.py`.
  - Alt text: (1) "Mind map of glowing linked spheres labelled Idea, Sketch, Build, Test and Share"; (2) "Colourful flower drawn with the ink brush on a glass board"; (3) "3D solar system with coloured planets and large 3D lettering"; (4) "Geometry lesson on a chalkboard with a right triangle and a 3D formula"; (5) "Timeline replaying a board step by step, showing Plan, Draw and Build".
- Correct `store_listing.md` first. It promises features users can't reach or that aren't in the code: 20+ solids (only the sphere has a button), 48+ stickers, ribbon and flat tape brushes, stylus pressure and tilt, the compass with snap views, and a 90/120 Hz mode.
- Start with **internal testing**, then closed testing. A personal account created after 13 November 2023 needs 12 testers for 14 days in a row before it can apply for production.
