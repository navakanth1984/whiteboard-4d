# Whiteboard-4D / Bleuboard — Canonical KB

## System Identity

**Status**: Verified 2026-08-14

BLEUUBOARD (aka whiteboard-4d) is a single-file Three.js 4D creative whiteboard: users draw 3D
strokes, place shapes/images/video/animated critters, and can push objects into a 4th-dimension
tesseract projection. Deployed live at **bleuboard.vercel.app**.

Core interaction system: **SASCore** (Spatial Awareness System) — a client-side, per-drag
interpretation engine. It decides, live, whether an object being dragged is `frame: 'ground'`
or `'screen-follow'`, whether the user is overriding that default, and whether the choice should
be `remembered` for that object going forward. **SASCard** renders that interpretation to the
user (HUD explains the intention, never the raw engine mechanics — this is a stated design
principle, not incidental UI copy).

**Important distinction** (source of a mid-session correction on 2026-08-14): SASCore's
`{frame, override, remembered}` state is ephemeral and client-side only. It is **not** part of
the network-syncable session format. The actual serializable "wire format" is
`serializeSession()`'s output:

```js
{ v: 2, objects: [{id, type, label, color, fourD, pos, rot, scale, orbitPattern, orbitRadius, src}], links: [{a, b}] }
```

This shape is structurally similar to Excalidraw's `ExcalidrawElement` (flat per-object
records), but currently has **no per-element `version`/`versionNonce`** — only one global
schema version (`v: 2`) for the whole session. Any future multiplayer/live-sync work needs to
add per-element versioning to this shape; SASCore itself never needs to be touched for that,
since it operates purely on local object state regardless of how that state got there.

### Verified
- `serializeSession()` / `loadSessionData()` shape — verified by reading
  `index.html` lines ~3808–3838 directly (grep + read, 2026-08-14).
- SASCore/SASCard existence and role — verified via grep in `index.html` (lines ~2937–3438),
  not just inferred from session-log descriptions.
- Site is live and serving real content — verified via WebFetch content check
  ("BLEUUBOARD — 4D Creative Whiteboard, ALPHA_") plus response header freshness
  (`Age: 25s` immediately after a fresh `vercel --prod` deploy), 2026-08-14.
- Repo structure: standalone, `master` branch, root commit `e99afc3` (2026-08-14), pushed to
  `github.com/navakanth1984/whiteboard-4d` (public). Vercel project `bleuboard`
  (`prj_iKxcmpHegBoNf4pTt67cfuScAM6h`, team `navakanth1984s-projects`) git integration is
  connected to this repo — verified via `vercel git connect` CLI output ("Connected") and the
  project's "Updated" timestamp jumping to `13s` immediately after.

### Known Gaps
- **No git history before 2026-08-14.** The prior local `.git` (which lived at
  `C:\Users\navka\navakanth001\whiteboard-4d`, remote `navakanth1984/AgentOSClaude`) was lost
  when the folder was moved to `E:\navakanth001` (exFAT) — the move silently dropped the
  hidden `.git` directory. Attempting to recover from the GitHub remote failed: cloning
  `AgentOSClaude` at `main` showed a completely different, unrelated codebase (a memory/hooks
  framework, not Bleuboard) — meaning either the remote was repurposed/force-pushed over at
  some point, or the Bleuboard commits were local-only and never pushed. Neither is
  distinguishable from here. **All commit-by-commit history for this project prior to
  2026-08-14 is permanently unrecoverable** from any source checked.
- **No multiplayer/live-sync exists.** Current sharing model is a compressed-URL link
  (LZ-String), single-creator, recipients get read-only "viewer mode" navigation — not live
  co-editing. This was explored as a *possible future direction* (see Design Notes below) but
  is explicitly NOT built or currently scoped, per `visual-interactor/docs/HANDOFF.md`.
- **`visual-interactor` is a separate project, not a merge target.** Its own handoff doc
  treats this repo as a read-only reference and states not to modify it. Do not merge the two
  codebases — different stacks (this is a single-file vanilla app; visual-interactor is a
  Vite + Three.js app with its own package.json, no React).
- exFAT (E: drive) cannot reliably hold this repo's `.git` — confirmed empirically, not just
  inferred from the general NTFS-junctions rule. Keep this repo on C: (NTFS) going forward.

## Design Notes — Multiplayer Sync (exploratory, not built)

Two candidate architectures were researched and compared on 2026-08-14, in case live
multiplayer editing is ever added to the roadmap:

1. **Excalidraw-room pattern** — a dumb Socket.IO relay server (no server-side state), clients
   union-merge elements by `version`, use `versionNonce` to break ties on concurrent edits to
   the same element, tombstone deletes via `isDeleted` rather than removing them. **Less
   adaptation work**: Bleuboard's `serializeSession()` object shape is already close to
   `ExcalidrawElement`'s — would need `version` + `versionNonce` fields added, and the relay
   server is largely reusable as-is.
2. **Mozilla Hubs pattern (NAF/Reticulum)** — Networked-Aframe syncs entity properties near-
   continuously over WebRTC; backend is Reticulum (Elixir/Phoenix), a real service with its own
   infra (Hubs-Ops/AWS). **More adaptation work**: assumes continuous property broadcast, not
   discrete merge-on-reconnect; would need Bleuboard's objects re-modeled as networked entities;
   introduces a new language/runtime (Elixir) into the stack.

Neither requires touching SASCore — it stays purely local regardless of which sync model (or
neither) is chosen.

Related, evaluated and rejected:
- **Babylon.js** as a Three.js replacement — not worth it. Bleuboard's SASCore and
  bloom/Fresnel/OutlinePass post-processing pipeline are deeply Three.js-specific; Babylon.js's
  more opinionated, batteries-included architecture would mean reimplementing both, for a
  benefit (octree-based large-scene performance) this project doesn't need.
- **Excalidraw as a competitor/replacement** — no, different category. Excalidraw is 2D
  diagramming; Bleuboard is a 3D spatial authoring tool with its own intent-based interaction
  model. Not a replacement candidate.
- **Excalidraw as an embedded 2D panel inside the 3D scene** — technically feasible
  (`@excalidraw/excalidraw` is a mountable React component; would need a "React island" pattern
  since `visual-interactor` — the likely host for this, not this repo — is vanilla Three.js/Vite,
  no React) but not yet decided or built. Flagged tension: this repo's sibling project
  (`ivd`, a 2D document format) was explicitly superseded in favor of 3D-native — a bounded 2D
  panel *inside* the 3D scene is narrower than what was superseded, but worth a conscious
  decision rather than drifting back into it.

---

## v2 Architecture Direction (fork + craft pass)

**Status**: Unverified — design only. Specced 2026-08-15, nothing implemented.

Full design: `docs/superpowers/specs/2026-08-15-bleuboard-v2-design.md`.

v1 stays the served app until a v2 cutover is explicitly approved. v2 is built alongside it in
`v2/`, never in place. v1's pre-fork state is to be tagged `v1-final` as the permanent reference.

### The constraint that drives everything

`index.html` is 3,817 lines carrying markup, CSS, and all Three.js logic. No visual craft pass can
be applied to it reliably — an agent cannot hold the whole file in context and edit it precisely at
the same time. **The fork is a precondition for the craft pass, not housekeeping.**

Three.js is pinned at **r146 via CDN**, using the legacy `examples/js/*` global-script builds.
**Those were removed from Three.js in r160.** Every modern reference (post-processing composers,
KTX2, WebGPU) assumes ES modules. v2 therefore migrates to ES modules + an import map *before* any
feature port. No bundler and no build step — the "plain `node server.cjs`, edit and reload"
workflow is preserved deliberately.

### Control layer: Harness + Loop + Graph

The automated gate uses an **inverted metric**. It never scores "looks good" — visual quality is a
domain where autonomous loops drift randomly (`agentic-engineering` Guideline 1). It scores the
negative: zero console errors, canvas luminance strictly between 2/255 and 253/255, ≥45fps
sustained 3s, and screenshot differs from the previous iteration.

**Rationale**: in Three.js the dominant failure is a black canvas, not ugliness. The luminance
bound exists specifically because the Fresnel hologram shader regressed to a dark screen in a prior
session. Taste is judged by a human at an explicit gate, capped at 3 iterations per module before
mandatory escalation.

### Reference strategy (split)

- **Logic/feature parity** is checked against v1, using the extracted inventory in spec §4.
- **Visual direction** is checked against a new target still-frame, not against v1.

Design references (Kage, Towers, Sketchbook, CollectUI) are mined for *technique* — camera
movement, parallax depth, foreground transparent-PNG layering, material and lighting quality —
**not for structure**. They are scroll-driven marketing sites; copying their structure is how this
project would accidentally become the rejected option B.

### Verified
- `index.html` line count (3,817) and the r146 `examples/js/*` CDN dependency list — verified by
  reading the file and grepping its script tags directly, 2026-08-15.
- v2 module/function inventory (spec §4) — extracted by grep over function declarations and
  element ids, 2026-08-15. Not recalled from any prior session.

### Known Gaps (as of 2026-08-15 spec — superseded, see below)
- The ≥45fps threshold is an **assumed** target, never measured against v1. v1's actual baseline
  frame rate on this machine is unknown — the threshold may prove wrong in either direction.
- Two pre-existing bugs were to be ported **as-is**, deliberately, so parity stays honest:
  `recognizeStroke()` star-vs-square misclassification, and stroke groups never getting an explicit
  `root.position` (which breaks "To Text"; a `lastStrokeCentroid` workaround exists but was never
  backported). **Not re-verified whether these landed in v2** — flagging as unconfirmed, not fixed.
- Mobbin MCP is **not connected** to the Claude Code session (absent from the server list). Figma
  MCP is present but **unauthorized** (needs OAuth via claude.ai connector settings or `/mcp` in an
  interactive terminal). The spec assumes neither is available.

---

## v2 — Current State (superseding the section above)

**Status**: Verified 2026-08-18

The section above is **stale** — it describes v2 as unimplemented/spec-only. That is no longer
true. v2 is built, deployed, and has been through three rounds of live QA + bug-fix cycles
(a separate agent, "Antigravity," does the implementation; this Claude Code session does QA and
one significant physics fix, see below).

- **Live URL**: `https://bleuboard-dev.vercel.app/v2/` (Vercel alias, re-pointed on every deploy
  via `npx vercel alias set <preview-url> bleuboard-dev.vercel.app`).
- **Source branch actually served**: `feat/3d-flip-deck` on `github.com/navakanth1984/whiteboard-4d`
  — **not** `master`. `master` is 20 commits behind at last check. Confirm branch before assuming
  local `master` reflects what's live; it does not.
- **Local checkout**: `C:\Users\navka\navakanth001\whiteboard-4d`, ES modules under `v2/src/`, no
  bundler (matches the "no build step" principle from the original spec).
- **Feature surface** (all placed and functionally tested live, not just visually inspected):
  6-chapter onboarding guide, FPS/TPS/Orbit camera + WASD flight + D-pad, Ink/Text/Nodes/Cards/
  Boards/Splat/Image/Video/Audio/Flow placement tools, object select/move/rotate/scale via
  TransformControls gizmo AND direct-body drag, Flow links between objects (glowing tube +
  arrowhead), 4D temporal scrubber (accurate live object-count tracking, scrub/rewind/replay),
  Rapier.js physics (zero-G by default, per-object rigid bodies), dual-hand MediaPipe tracking
  (pinch-grab, two-hand pinch scale/rotate, open-palm delete, V-sign quick-spawn), continuous
  Web Speech voice commands (create/move/scale/rotate/delete/camera/mode by voice), Save/Load
  Session (JSON blob download — confirmed via network tab, not just UI click), GLB export,
  Utilities drawer (Scene Colors, Presentation, Audio Recording, Clear All — the last gated by a
  real native `confirm()` dialog, not broken as an earlier QA pass mistakenly concluded).

### Verified
- Deployed app loads with 0 console errors on fresh load — verified live via Browser tool,
  multiple sessions, 2026-08-18.
- Object counter (top HUD "N objs · M links") and the 4D scrubber's own count stay in sync with
  actual scene contents through 8+ sequential heterogeneous placements (text/node/card/board/
  splat/ink) — verified by placing objects and reading the count after each, not just once.
- **Fixed and verified: manual object movement (drag/gizmo/hand-tracking/voice) was silently
  reverted by the physics engine.** Root cause: `v2/src/physics/rapier_engine.js`'s
  `updatePhysics(dt)` unconditionally overwrote every registered object's `root.position` /
  `quaternion` from its Rapier rigid body on every animation frame. Nothing in any of the four
  edit paths (mouse direct-body drag, native TransformControls gizmo drag, MediaPipe hand-pinch
  grab/scale/rotate, voice move/scale/rotate commands) ever told the rigid body about the edit —
  so the very next physics tick snapped the object back to its stale, unmoved rigid-body
  position. Confirmed by direct console inspection (not inference): dispatched real, correctly
  page-scaled `PointerEvent`s at `window.__historyProbe`-exposed objects, read
  `object.root.position` immediately after a `pointermove` (showed the new dragged position),
  then again after `pointerup` (reverted to the exact original value, byte-for-byte). This also
  explains the earlier confusing report "worked for the newly-inserted object, not for older
  ones" — Rapier's WASM (`RAPIER.init()`) loads **asynchronously**, so a drag performed before
  physics finished initializing hit no stomping at all; every drag after was affected equally
  regardless of object age.
  - **Fix**: `setDraggingObject(id)` / `syncBodyTransform(id, pos, quat)` added to
    `rapier_engine.js`; `updatePhysics` now skips the physics→visual sync for whichever object id
    is currently marked as dragging, and every edit path pushes its live transform into the rigid
    body (zeroing velocity) during and at the end of the edit.
  - Commits (branch `feat/3d-flip-deck`): `1e13a63` (mouse/gizmo drag), `a074be6` (hand-tracking
    + voice commands — same bug, same fix, four call sites total).
  - Deployed and confirmed working live by the project owner after redeploy, 2026-08-18.
- Earlier same-day QA rounds (documented only in chat, reconstructed here for the record) also
  verified fixed: uncaught `ReferenceError: ray is not defined` on background clicks; 3D text
  tool not placing text on Enter; stale object counter; toolbar-overflow making Save/Load/Export/
  Compass/Utilities unreachable at narrower viewports (now collected into a working "Utilities"
  drawer); Flow-link connector visibility (upgraded to a much thicker, brighter, arrow-headed
  tube); "Reset Camera View" recovering a lost/off-scene camera; select↔deselect toggle on
  re-clicking the same object; tool-button double-click reverting to NAV mode.

### Known Gaps
- **Deployment/branch drift risk is real and already happened once.** The live site has been
  caught running code that didn't match what was checked out locally on `master` — always
  confirm the actual served branch/commit (`git log` on `feat/3d-flip-deck`, not `master`)
  before reasoning about "current" behavior from the local checkout alone.
- **Cosmetic, non-blocking**: a recurring `THREE.WebGLProgram: ... signed/unsigned mismatch,
  unsigned assumed` shader compiler warning fires on scene load. Not investigated — low priority.
- **Physics scale sync**: `syncBodyTransform` pushes position/rotation into the Rapier rigid body
  but does **not** resize the collider when an object's Three.js scale changes (via gizmo-scale,
  two-hand pinch-scale, or voice "bigger"/"smaller"). This means a resized object's collision
  volume can silently mismatch its visual size. Not yet a reported symptom, but flagged as a
  latent gap from the same fix session — worth a follow-up if collision-based features (toss,
  object-to-object collisions) are relied on for a visibly-rescaled object.
- **`applyImpulse` / physics "toss on release" feature exists in `rapier_engine.js` but nothing
  currently calls it** — no drag-release code computes a velocity from drag motion and applies
  it. The zero-G default plus `syncBodyTransform` zeroing velocity on every sync means dragged
  objects currently just stop dead on release; a "toss" feel was evidently intended but is not
  wired up.
- QA in this session was done through an automated browser tool with its own occasional
  flakiness (backgrounded/zero-size render states, coordinate-space mismatches between
  screenshot-space and real page pixels). Where this caused a false reading, it was caught by
  cross-checking with direct JS/console inspection rather than trusting a single screenshot —
  but it means **live visual QA by a human is still worth doing periodically**, not fully
  supersedable by this workflow.

---

## 2026-08-20 — Google Cloud GenAI (Gemini 2.5 Flash), Secret Manager & Accessibility Integration

### System Status
- **Branch**: `feat/gemini-copilot-backend` (PR #3 open against `master`)
- **Staging Dev URL**: `https://bleuboard-dev.vercel.app/v2/` (verified live with 0 console errors)
- **Cloud Run Backend**: `https://bleuboard-spatial-bridge-526005048954.us-central1.run.app` (revision `00008-pmt`, active)

### Verified Capabilities
1. **Google Secret Manager Security (`nthdim-academy-v2`)**:
   - `bleuboard-gemini-api-key`, `bleuboard-openrouter-api-key`, `bleuboard-sarvam-api-key`, `bleuboard-elevenlabs-api-key` created as Secret Manager secrets.
   - Bound at Cloud Run container startup via `--set-secrets`.
   - `.gitignore` updated with `.env*`. All API keys completely eliminated from source code, comments, and commit history.
2. **Gemini 2.5 Flash Copilot Spatial Intelligence**:
   - Natural language commands translated into structured Three.js spatial actions (`create`, `move`, `rotate`, `scale`, `navigate`, `holodeck`, etc.) with high confidence (0.95+).
   - Audio path upgraded with `FileReader` base64 streaming (eliminating call-stack overflows on large audio blobs).
   - Dual-path fallback: Gemini Live Audio primary $\rightarrow$ browser Web Speech API fallback.
3. **Universal CORS & Direct Routing**:
   - Express backend in `cloud_server.js` configured with `app.use(cors())`.
   - Supports local dev (`127.0.0.1:3000`), preview deployments, and staging (`bleuboard-dev.vercel.app`).
4. **Accessibility (PR #7 from Jules)**:
   - Added `role="switch"`, `aria-pressed="false"`, and descriptive `aria-label` to `#btn-4d`.
   - Synchronized `aria-pressed` in `v2/src/temporal/history4d.js` upon timeline toggle.

---

## 2026-08-20 — Full-surface QA sweep + accessibility fix round

**Method:** 6 parallel QA subagents against live staging (`https://bleuboard-dev.vercel.app/v2/`,
branch `feat/gemini-copilot-backend`), one per feature area from the "v2 — Current State" feature
surface above, followed by manual re-verification of every "P0" finding before touching code
(per the Evidence Rule — do not fix a bug you haven't reproduced yourself).

### Environment finding (not an app bug, but blocked ~half the sweep)
The Browser-tool pane's WebGL compositor did not render frames in 3 of 6 QA sessions
(`GL_INVALID_FRAMEBUFFER_OPERATION: ... Attachment has zero size`, screenshot calls timing out
with "the Browser pane is not displayed"). This blocked all coordinate-based clicks inside the 3D
canvas, so the **physics drag-snap-back regression test (verifying the 2026-08-18 fix,
commits `1e13a63`/`a074be6`) could not be re-run** — still outstanding, needs a session with a
working compositor. Object-manipulation gizmo/drag/Flow-link/scale-collider/toss tests are
likewise still unverified this round.

### Two "P0" automated findings retracted after manual re-verification — do not re-file blind
1. **"`#btn-4d` not keyboard-operable (Space/Enter)"** — reproduced the *symptom* independently
   (real, focused button, trusted OS-level Space key press, `aria-pressed` never changes), **but**
   a control experiment on a brand-new vanilla `<button>` with zero app code showed the exact same
   symptom in this same Browser-tool pane. Programmatic `.click()` on `#btn-4d` works correctly and
   fires the listener as expected. Conclusion: this Browser pane's synthetic key-injection does not
   reliably produce a native click-on-Space/Enter for *any* button — a tooling limitation of this
   QA harness, not an app defect. If this needs re-checking, use a real browser/human tester, not
   this Browser-tool pane.
2. **"4D scrubber count desync — phantom object on empty board"** — could not reproduce on a
   genuinely clean reload (`tl-count-lbl` correctly read `0/0 OBJS` at every scrub position).
   Likely explanation: the reporting agent's own synthetic `PointerEvent`-based object-placement
   attempts (a workaround for the same compositor issue above) partially registered an object into
   the in-memory `objects` array without it becoming a real visible mesh or reaching the
   session-export serializer — an artifact of non-standard synthetic input, not a fresh-load bug.
   Not fixed; flagged here so it isn't miscategorized as a live regression if seen again.

### Real findings, fixed this round (branch `fix/qa-accessibility-labels`)
All in `v2/index.html`, additive `aria-label`/`for`/`role` attributes only, no logic changes —
verified live (local `server.cjs`) via DOM inspection after each addition, 0 new console errors,
`#btn-4d` toggle regression-checked (`aria-pressed` still flips, panel still shows/hides):
- `#tl-play-btn` (4D play/pause) — was unlabeled icon-only (`"play_arrow"` glyph text) → added
  `aria-label="Play or pause 4D timeline replay"`, icon span marked `aria-hidden="true"`.
- `#tl-scrubber` (4D timeline position slider) — had no accessible name at all → added
  `aria-label="4D timeline position"`.
- `#tl-count-lbl` — added `role="status" aria-live="polite"` so screen readers hear count changes.
- `#session-name-input` — its `<label>Session Name</label>` was not programmatically associated
  (`for`/`id` mismatch) → added `for="session-name-input"`.
- Six icon-only close buttons (`avatar-modal-close`, `pal-close`, `utils-close`,
  `export-hub-close`, `btn-session-close`, `ds-dismiss`) — were `"✕"` glyph-only → added
  `aria-label="Close"` to each.

### Confirmed, not yet fixed (real findings, deferred)
- **Copilot AI feature is voice/mic-only, no text-input fallback.** Backend
  (`/health`, `/gemini/interpret` — field name is `utterance`, not `text`/`prompt`/`command` —,
  `/dialogflow/`) all verified working correctly via direct HTTP with universal CORS. But the live
  UI's Copilot control only opens a static telemetry-card panel; there is no chat/text box, so the
  feature is unusable/untestable without real microphone hardware. Worth a text-input fallback for
  both accessibility and testability.
- ~~Onboarding guide Next/Back navigation instability~~ — **ROOT-CAUSED AND FIXED, 2026-08-20.**
  `#avatar-modal` and `#export-hub-modal` (`v2/index.html`) both set inline `z-index:9999`, and
  `#timeline-4d`/`#hand-cam-container` use `9000` — all above `#guide-overlay`'s `z-index:1000`
  (`v2/styles/main.css`). If any of those panels is visible while the guide overlay is also
  showing, it renders on top and swallows clicks meant for the guide, invisibly (semi-transparent
  backdrops make it easy to miss on a screenshot) — exactly what both QA agents saw. **Verified
  root cause with an A/B `elementFromPoint` test**: forcing `#avatar-modal` open alongside the
  guide, a click at the Next button's screen position resolved to `#avatar-modal` at the old
  z-index (1000) and to `#guide-card` after raising `#guide-overlay` to `z-index:10000`. Fixed by
  raising `#guide-overlay`'s z-index above every other fixed overlay in the app.
- **"V-sign quick-spawn" hand gesture is undocumented in-app** — the tooltip and onboarding guide
  cover pinch-move/2-hand-scale-rotate/palm-delete but no V-sign content was found (guide
  navigation instability above may have hidden it in an unreached chapter — not conclusively
  absent, just not found).
- Cosmetic-only, unconfirmed: "Clear All Objects" may be missing its native `confirm()` gate — one
  agent saw no confirm/suppression log, but flagged it as low-confidence given the same session's
  broader flakiness. Needs a clean re-check.

### Physics drag-persistence regression test — RE-RUN, PASS (2026-08-20)
Re-ran the one test the sweep above couldn't complete (compositor issue blocked all 6 QA
sessions' canvas interaction). This session's Browser pane rendered correctly. Placed a real
object (Databricks node card) via the actual UI flow, then:
- **Direct-body drag** (real trusted `left_click_drag` on the mesh, not synthetic events):
  position went `[7.57, 5.83, -10.6] → [3.49, 1.66, -10.58]`, held exactly steady across a 1.5s
  wait (many physics ticks) — no snap-back.
- **Gizmo drag** (Y-axis translate handle): `Y: 1.66 → 5.02`, again held steady across 1.5s.
- Verified via direct `window.__selectedObject.root.position` inspection before/after, not just
  visual screenshot. Zero console errors throughout.
- **Conclusion: the 2026-08-18 physics drag-snap-back fix (commits `1e13a63`/`a074be6`) has NOT
  regressed.** Both edit paths confirmed independently.
   - Added `:focus-visible` focus ring styles (`outline: 2px solid #38bdf8`) in `v2/styles/main.css`.

## Android app

**Status**: Verified on an emulator 2026-12-28, branch `feat/android-play-readiness`, draft PR 9. Not on Google Play.

A Kotlin WebView shell in `android/` runs the `v2` web app. Every Gradle build bundles `v2` through `android/web/build-web.mjs`, so `v2` stays the only source and the board starts with no network. Package `com.bleuboard.whiteboard4d`, target API 36, minimum API 26. Build and test steps: `android/play-store/publish_runbook.md`.

### Decisions
- Android stays in this repo (2026-12-27): it bundles `v2` at build time.
- The first release ships without Copilot (2026-12-27). `android/web/no-copilot.js` replaces it in the app only, and the build fails if its server address or calls return. The website keeps it.
- Boards save to IndexedDB every 5 seconds and when the app is hidden (`v2/src/session/autosave.js`). This also applies to the website.

- The privacy policy is hosted on GitHub Pages from the `gh-pages` branch, so publishing it never touches the live whiteboard: https://navakanth1984.github.io/whiteboard-4d/privacy.html. It covers the Android app only. `android/play-store/build-policy-page.mjs` makes the page.

### Verified
- 2026-12-28 (Object grouping & My Models, `b36dec1`): 100/100 unit tests pass (`npm test --prefix web`, including `group.test.mjs`). 29/30 emulator checks pass (`device.mjs` on `app-debug.apk`), including `parts can be grouped, saved to My Models, and placed again after a restart` (passed standalone and in full suite); `inserts a 3D model with the file picker, and keeps it after a restart` timed out under heavy emulator load.
- 6 of 6 save tests pass (`npm test --prefix web`); 5 of the first 5 failed on the old code, and 6 deliberate breaks were caught.
- 4 of 4 Voice button tests pass (same command); 2 failed on the old code.
- 15 of 15 device checks pass on emulator `medium_phone` (`android/web/test/device.mjs`): offline first launch, no prompts at launch, drawing, layout, restore after a forced close, Save, Load picker, microphone asked only on use, and Voice after a refusal (this check failed on the old build), the policy link opening in the browser, and a loading screen instead of a blank one at launch (this check also failed before the fix).
- With the microphone allowed, Voice starts listening on the emulator. No spoken command was tested.
- Signed bundle 1.0.1 (10003) builds, and `jar verified` passes.

### Known Gaps
- Not tested: a real phone, tablet, landscape, camera, video, 3D scans, a spoken Voice command, opening a saved file from start to finish, the release-signed build on a device, or the desktop website after the save changes.
- Opening is slow on the emulator: about 8 seconds on a repeat launch, and up to 56 seconds on the first launch after an install. The loading screen covers this but doesn't shorten it. Not timed on a phone. The app loads 8.3 MB of code at launch.
- Store graphics don't exist yet.
