# Play Console answers: Data safety and audience

Based on the code and server settings checked on 27 December 2026. Recheck if Copilot, its server or any online feature changes. The answers must match `PRIVACY_POLICY.md`.

## Data safety
- **Does the app collect or share any required user data types?** Yes
- **Is all collected data encrypted in transit?** Yes
- **Can users create an account?** No
- **Can users ask for their data to be deleted?** Yes, only if you will answer requests sent to the contact email. Otherwise No.

| Data type | Collected | Shared | Processed ephemerally | Required or optional | Purpose |
|---|---|---|---|---|---|
| Audio: voice or sound recordings | Yes, Copilot | No (1) | No (2) | Optional | App functionality |
| App activity: other user-generated content (Copilot text, item names and labels) | Yes, Copilot | No (1) | No (2) | Optional | App functionality |

1. Google processes this for us as a service provider, which Play doesn't count as sharing. Check that this is still true if the provider changes.
2. The September draft said Yes. Google keeps Gemini requests for a limited time, so No is the accurate answer.

Not collected: name, email, location, contacts, photos, videos, files, device or advertising IDs. Pictures, camera video and presentation recordings stay on the device.

## Audience and content
- **Target age: 18 and over.** Google's [Gemini API terms](https://ai.google.dev/gemini-api/terms) don't allow its use in apps directed at, or likely to be used by, under-18s. A 13+ audience would need Copilot removed first.
- **Ads:** No
- **Financial, health, government and news features:** No
- **Sign-in needed for review:** No

## Before relying on these answers
- Confirm that the server's Gemini key belongs to a Google Cloud project with billing on. Billing is on for the project that hosts the server, but the key itself wasn't checked. Without billing, Google may use the recordings to improve its products and the policy would be wrong.
- Fill in the developer name, contact email and date in `PRIVACY_POLICY.md`, then publish it as a public web page. Play doesn't accept a PDF.
