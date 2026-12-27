# Privacy Policy for BLEUUBOARD 4D

**Effective Date:** September 24, 2026  
**Developer:** BleuBoard Creative Systems  
**App:** BLEUUBOARD 4D — Spatial Studio (`com.bleuboard.whiteboard4d`)

## 1. Overview
BleuBoard Creative Systems ("we", "us", or "our") builds privacy-first creative software. This Privacy Policy describes how BLEUUBOARD 4D handles user information on Android devices.

**Summary: The core BLEUUBOARD 4D spatial canvas operates locally on your device. We do not collect personal identifiers, sell user information, or track user activity for advertisers.**

---

## 2. Information We Do NOT Collect
- We do not collect names, email addresses, phone numbers, or account credentials.
- We do not collect device identifiers, advertising IDs, or GPS locations.
- We do not sell user data or include third-party advertising SDKs (no AdMob, Facebook SDK, or commercial trackers).

---

## 3. On-Device Device Permissions & Data Usage

BLEUUBOARD 4D requests the following Android permissions exclusively to power in-app creative capabilities:

| Permission | Purpose | Data Handling |
|---|---|---|
| `CAMERA` | Allows you to capture photos or live video textures to import as floating 3D panels in your scene. | Processed entirely in volatile device memory and local sandboxed storage. Never transmitted externally. |
| `RECORD_AUDIO` | (1) Local spatial voice memos attached to 3D pins. (2) Optional Voice Copilot commands. | Local memos remain 100% on-device. When the optional Voice Copilot is explicitly triggered by tapping the microphone icon, short ephemeral voice snippets are encrypted via HTTPS and sent to a secure Cloud Run AI proxy to interpret commands (e.g. "place a cube", "switch to draw mode"), then immediately discarded. Audio is never stored or used to train public models. |
| `VIBRATE` | Subtle haptic feedback during 3D manipulation, drawing, and UI button interactions. | Hardware trigger only. |
| `INTERNET` | Secure loading of the local asset bridge and optional Voice Copilot / web textures. | Encrypted TLS communication. |

---

## 4. Data Storage & Ownership
All 3D drawings, notes, models, and sessions are stored strictly on the local device filesystem within the application's sandboxed storage. You retain 100% ownership of everything you create. You can export (GLB/GLTF/PNG/JSON) or delete your files at any time.

---

## 5. Children's Privacy (COPPA Compliance)
BLEUUBOARD 4D does not knowingly collect any personal information from children under the age of 13. The application is rated Everyone and is completely safe for all age groups.

---

## 6. Contact Us
For any privacy questions or requests regarding BLEUUBOARD 4D, contact:
• Email: `privacy@bleuboard.app`
• Website: `https://bleuboard.app`
