# Play Console answers: Data safety and audience

Based on the app code checked on 27 December 2026, for the version without Copilot. Recheck if any online feature changes. The answers must match `PRIVACY_POLICY.md`.

## Data safety
- **Does the app collect or share any required user data types?** No
- **Can users create an account?** No

Why "No" is accurate for this version:
- The app has no server, accounts, ads or analytics. The build fails if the Copilot server address or its AI calls are in the package.
- Boards, pictures, camera video and Presentation recordings stay on the device.
- Downloads from jsDelivr and Google are ordinary file requests. They carry an IP address but no user content, and the app doesn't use the IP address for anything.
- Voice commands go to the speech recognition service on the device, not to us. This is the one judgement call: that service may send speech to its provider, often Google. If you prefer the cautious answer, change the first answer to Yes and declare Audio: voice or sound recordings as collected, shared, optional, for app functionality, and encrypted in transit.
- Not tested: Voice with the microphone allowed. The app was only checked up to the permission prompt and with it refused.

## Audience and content
- **Target age:** 13 and over
- **Ads:** No
- **Financial, health, government and news features:** No
- **Sign-in needed for review:** No

## If Copilot comes back
These answers would be wrong. It sends voice recordings to a server and to Google's Gemini API, which keeps them for a limited time. Google's [Gemini API terms](https://ai.google.dev/gemini-api/terms) also rule out apps directed at, or likely to be used by, under-18s. See `android/web/no-copilot.js`.

## Before relying on these answers
Check that the live policy, https://navakanth1984.github.io/whiteboard-4d/privacy.html, still matches `PRIVACY_POLICY.md`. Enter that address in Play Console.
