# Google Play Console — Data Safety Form Answers

Use this reference when completing the **Data Safety** questionnaire in Google Play Console for **BLEUUBOARD 4D (`com.bleuboard.whiteboard4d`)**.

---

### Question 1: Does your app collect or share any of the required user data types?
- **Answer:** **Yes** (Only for optional Voice Copilot ephemeral audio processing when user taps the mic).

#### Data Type Breakdown:
- **Audio files / Voice recordings:**
  - Collected? **Yes** (Ephemeral only).
  - Shared? **No**.
  - Is this data processed ephemerally? **Yes** (Data is kept only in memory, not saved to disk, and used only to service the voice command request in real time).
  - Is this data required or optional? **Optional** (Users can use all 3D canvas tools, drawing, and UI buttons without ever using Voice Copilot).
  - Purpose: **App functionality**.

---

### Question 2: Security Practices
- **Is user data encrypted in transit?** 
  - **Yes** (All communication uses HTTPS/TLS).
- **Do you provide a way for users to request that their data be deleted?**
  - **Yes** (Ephemeral data is destroyed instantly after inference; all local canvas data can be cleared by deleting app storage).

---

### Question 3: Privacy Policy URL
- Enter the public URL hosting `PRIVACY_POLICY.md` (e.g. `https://bleuboard.app/privacy`).

---

### Question 4: Target Audience and Content
- **Target Age:** **13 and older** (Ensures full compliance without triggering Families Policy complexities).
- **Does your app contain ads?** **No**.
- **Financial Features / Government Features:** **No**.
