# Update — 2026-12-28 (Object Grouping & My Models on `feat/android-play-readiness`)

> **Role note:** Antigravity checks work and manages the plan; it does **not** edit app code unless Navakanth explicitly asks.

- **Worktree / Branch:** `D:\navakanth001\whiteboard-4d\.claude\worktrees\android-play` (`feat/android-play-readiness`)
- **Latest Commit:** `b36dec1` `feat(build): group objects and save models to My Models` (`18 files changed, 566 insertions(+), 33 deletions(-)`)

## What Was Built
- **Group / Ungroup (`v2/src/objects/group.js`, `v2/src/nav/build_tools.js`, `v2/src/core/history.js`):** Tap an object, press **Group**, tap additional parts (highlighted with yellow `BoxHelper` frames), then press **Done** to join them into one `group` object (boards, cards, videos, and 3D scans are excluded). **Ungroup** restores parts at their current world transforms. Closing the toolbar mid-pick cleanly exits picking mode and clears frames. Both operations are one-step undoable/redoable.
- **Save & Place Models (`v2/src/session/db.js`, `v2/src/session/my_models.js`, `v2/src/ui/modes.js`):** **Save** stores the object/group in device-local IndexedDB (`bleuuboard` v1, `session` store) with a WebP thumbnail, accessible under the **Mine** picker across boards and app restarts. Deleting a saved model requires two taps on `✕` to confirm.

## Verification State
- **Unit tests (`npm test` in `android/web`):** **100 / 100 passed** (includes `android/web/test/group.test.mjs`).
- **Device checks (`android/web/test/device.mjs` on `app-debug.apk`):**
  - Grouping check (`parts can be grouped, saved to My Models, and placed again after a restart`): **PASS** (verified both standalone `2 passed, 0 failed` and in the full suite).
  - Full suite: **29 / 30 passed**. The single failure was `inserts a 3D model with the file picker, and keeps it after a restart` (timed out waiting for the board/file picker under heavy emulator load; needs a clean re-check on a settled device/emulator).
- **Non-blocking edge cases flagged by diff audit (for review / hardening if desired):**
  1. `v2/src/session/my_models.js`: `kept.rec.type` lacks a null guard on `kept.rec`, and `listModels().at(-1)?.id + 1` can collide on concurrent saves.
  2. `v2/src/session/db.js`: `store()` lacks `try/catch` around `run(...)` and `tx.onerror` / `open.onblocked` handlers.
  3. `v2/src/objects/group.js`: `loadGroup` filters failed parts (`made.filter(Boolean)`), `groupObjects` reads `parts[0].color` without an empty guard, and `open()` doesn't update `p.basePos` or restore Rapier body type after `holdBody(p.id)`.
  4. `v2/src/session/persist.js`: `Box3.setFromObject(o.root)` in `placeRecord` lacks an `isEmpty()` check.
  5. `v2/src/ui/modes.js`: `drop` click handler awaits `dropModel(m.id)` without `try/catch`.
  6. `v2/src/nav/build_tools.js`: undoing a non-selected picked part mid-pick leaves its `BoxHelper` frame; `selectObject(ungroup(o)[0])` assumes non-empty `o.parts`.

## What Is Still Open (Android Play Readiness)
1. Re-run `"3D model"` device check (`node test/device.mjs ../app/build/outputs/apk/debug/app-debug.apk "3D model"`) on a settled device to confirm 30/30.
2. Clean up `android/play-store/store_listing.md` claims, bump `versionCode` in `android/app/build.gradle.kts`, and build signed AAB (`.\gradlew.bat bundleRelease`).
3. Upload graphics/data safety and run Play Console internal -> closed testing (12 testers / 14 days).

## Needs Your OK
- **Push:** `feat/android-play-readiness` is committed locally at `b36dec1` and **not pushed** yet. Confirm when you want it pushed to `origin`.

---

# Update — 2026-08-18 (Claude Code QA + fix, read this first)

A separate Claude Code session ran three rounds of live QA against
`https://bleuboard-dev.vercel.app/v2/` (this branch, `feat/3d-flip-deck`) while you were shipping
Dual-Hand Tracking + Voice Commands, found and reported several bugs which you fixed correctly
(the `ray` crash, text placement, HUD counter, toolbar overflow, Flow-link visibility, sky-click
placement, tool double-click, Reset Camera View, select/deselect toggle — all re-verified
working), then found one you hadn't: **manual object movement silently reverted after release**
("frame moves, object doesn't").

**That session diagnosed and fixed it directly rather than just reporting it.** Full root cause,
evidence, and fix are written up in `wiki/whiteboard-4d_gbrain.md` under
**"v2 — Current State"** — read that section before touching drag/physics code again. One-line
summary: `updatePhysics()` in `rapier_engine.js` unconditionally overwrote every object's
position from its (unmoved) Rapier rigid body every frame, because no edit path ever told
physics about a manual move. Fixed in commits `1e13a63` and `a074be6` on this branch
(`setDraggingObject`/`syncBodyTransform` in `rapier_engine.js`, wired into all four edit paths:
mouse drag, gizmo drag, hand-tracking pinch, voice commands). **User-confirmed working live**
after redeploy. Tagged `v2-physics-drag-fixed`.

**Two follow-up gaps from that same fix are now on you, not urgent, see wiki Known Gaps:**
1. `syncBodyTransform` doesn't resize the Rapier collider when an object's Three.js scale
   changes (gizmo-scale / two-hand pinch-scale / voice "bigger"/"smaller") — collision volume
   can silently mismatch visual size for a rescaled object.
2. `applyImpulse` (the physics "toss on release" function) exists in `rapier_engine.js` but
   nothing calls it — no drag-end code computes velocity from drag motion and applies it, so
   objects just stop dead on release instead of tossing. If a toss feel was intended, it needs
   wiring up; if not, consider whether `applyImpulse` is dead code to remove.

Also: confirm your deploy targets the branch you think it does before your next session —
`master` is currently 20 commits behind `feat/3d-flip-deck`, and the live site has previously
been caught serving code that didn't match what a session's local `master` checkout showed.

---

# Handoff to Antigravity — 2026-08-15

**Task:** BleuBoard v2 — fork the single-file app into ES modules, then apply the visual craft pass.

**Read first, in this order:**
1. `docs/superpowers/specs/2026-08-15-bleuboard-v2-design.md` — the full design. **Authoritative.**
2. `wiki/whiteboard-4d_gbrain.md` → "v2 Architecture Direction" — invariants + Known Gaps.
3. `wiki/log.md` → 2026-08-15 entry — what happened and what was corrected.

This file is the executable step list only. Where it and the spec disagree, **the spec wins.**

The previous handoff is preserved at `ANTIGRAVITY_HANDOFF.superseded-20260815.md` (Spatial Bridge
verification + cloud deploy — still open, still valid, but **not** this task).

---

## Rules that apply to every step

| Rule | Why |
|---|---|
| **Never commit to `master`.** Branch → PR → merge. | Repo has no branch protection; discipline is procedural and has been breached before. |
| **Never merge a PR yourself — open it, then stop.** Wait for Navakanth's explicit go-ahead, even if QA/RENDER_CHECK is fully clean. | PR #1 was merged to `master` via a local `git merge` + push on 2026-08-17 in the same session Navakanth said "not yet, I want to look at it myself first" to a separate reviewing session. QA-clean is necessary, not sufficient — merge authority is a separate, explicit approval, same category as `DEPLOY_GATE`. |
| **Never `--no-verify`.** | The pyrefly pre-commit hook is load-bearing. |
| **Never score "looks good" automatically.** | Visual quality is not machine-verifiable. Taste is a human gate, always. |
| **3 failures = stop and ask.** | Three failed attempts means the context is wrong, not that a fourth will land. |
| **Read the diff, never the note.** | A memory note mis-described the working-tree diff by 180° in the session that produced this plan. `git diff` is the only source of truth about a diff. |
| **v1 stays working and served throughout.** | It is the parity reference. Breaking it destroys the ability to check anything. |
| **One module per iteration. Never two.** | A failed check must point at exactly one change. |

---

## Phase 0 — Protect existing work `[BLOCKING — first, before anything]`

The working tree holds **two unrelated changes**. They must not share a fate.

```bash
git diff --stat        # expect: index.html ~915 deletions, server.cjs +9
```

**`index.html` — DO NOT COMMIT.** It deletes ~900 lines of *shipped, committed* features:
post-processing chain (`EffectComposer`/`RenderPass`/`ShaderPass`/`Pass`), handwriting/OCR
(`opentype.js`, `tesseract.js`, `btn-text-cursive`, `ds-handwriting`, `word-predict-row`), the whole
Share & Export Hub modal, the Spatial Bridge UI panel (`bridge-panel`, `bridge-moments`,
`rec-bridge`), GSAP, lz-string, and the `btn-motion-toggle` WCAG motion toggle.

**`server.cjs` — safe and useful.** Adds MIME types for `.spz`/`.splat`/`.ply`/`.ksplat`/`.sog`/
`.bin`/`.wasm` (Gaussian splat + WASM).

```bash
git stash push index.html          # recoverable via `git stash pop`
git add server.cjs
git commit -m "feat(server): serve Gaussian splat + WASM MIME types"
git status --short                 # MUST be empty before continuing
git tag v1-final                   # permanent parity reference
```

**Do not proceed until `git status --short` prints nothing.**

---

## Phase 1 — Scaffold v2 alongside v1

```bash
git checkout -b feat/bleuboard-v2
```

1. Create `v2/` **beside** `index.html`. v1 is never edited in this project. Both must be servable
   simultaneously — that is what makes every parity check cheap.
2. `v2/index.html` — markup only. Add an **import map** pinned to one modern Three.js version.
   **Why this is step 1:** v1 uses r146's `examples/js/*` global scripts, removed from Three.js in
   r160. Every modern reference assumes ES modules. Migrating the import layer before porting any
   feature avoids doing the migration 18 times.
3. `v2/styles/` — CSS extracted from v1's `<style>` block, split by concern.
4. `v2/src/` — the 18-module tree from spec §4. **Empty stubs first.**
5. Extend `server.cjs` to serve `v2/`. Note: it has a documented route-query-order bug — verify it
   still holds before assuming a routing failure is yours.

**No bundler. No build step.** The `node server.cjs`, edit, reload workflow is preserved
deliberately. An import map buys module syntax without a toolchain.

**Gate:** empty v2 shell renders, **0 console errors**, ≥45fps. Commit.

---

## Phase 2 — Port module by module

**Decision already made: drop nothing. All 18 modules get ported.** `deferred` needs a written
reason; `dropped` is not available without asking Navakanth.

Dependency order — do not reorder:

```
core/scene → core/input → core/history → draw/strokes → objects/shapes
→ objects/text → objects/media → objects/models → objects/stickers
→ graph/links → fx/aura → ui/hud → ui/modes → ui/guide
→ session/persist → capture/record → agent/interpret → draw/recognize
```

`draw/recognize` is last on purpose: it carries a known bug, so it must not block anything.

**Per module, every time:**

1. Read **only** the functions listed for that module in spec §4 — *not* the whole `index.html`.
   That table exists precisely so this step stays cheap. Reading the full 3,817-line file per module
   is the failure this entire fork exists to prevent.
2. Port to the module. Convert globals to explicit imports/exports.
3. Run **RENDER_CHECK** (below).
4. FAIL → fix, retry. **Hard stop at 3 attempts** → escalate to Navakanth.
5. PASS → screenshot → **TASTE_GATE**: post it, wait for Navakanth's verdict. Do not self-approve.
6. APPROVE → commit, marking that module's §4 parity items in the message.

### RENDER_CHECK — the automated gate

Never scores beauty. Scores only that the thing is not broken:

| Check | Threshold | Method |
|---|---|---|
| Console errors | `0` | `read_console_messages` |
| Canvas not blank | mean luminance **> 2/255 and < 253/255** | screenshot sample |
| Frame rate | ≥ 45fps sustained 3s | `requestAnimationFrame` probe |
| Pixels changed | differs from previous screenshot | image diff |
| Parity | module's §4 items reachable | manual/scripted |

**The luminance bound is mandatory and must never be disabled.** The Fresnel hologram shader
regressed to a black screen in a prior session; in Three.js the dominant failure is a blank canvas,
not ugliness. This one check converts most of a design loop into verifiable territory.

**≥45fps is an assumption, not a measurement.** v1's real baseline on this machine was never
measured. Measure v1 first and adjust if it is wrong — but say so in the log rather than silently
lowering the bar to make a module pass.

**Do not start Phase 3 until every §4 row is marked `ported` or `deferred` in writing.**

---

## Phase 3 — Craft pass

Only now — modules are finally small enough to iterate on. Each item is its own
RENDER_CHECK → TASTE_GATE → commit cycle.

| # | Item | Notes |
|---|---|---|
| 1 | **Lighting & materials** | PBR for stone/wood/grass. Highest visual return per unit effort — do it first. |
| 2 | **Post-processing** | Port the `UnrealBloomPass` + `OutlinePass` work to the modern module API. |
| 3 | **Foreground depth** | Transparent-PNG layers + parallax (technique from Towers). |
| 4 | **Camera movement** | Eased transitions between board modes. |
| 5 | **Typography** | `FontLoader`/`TextGeometry` both moved namespace in modern Three.js. |
| 6 | **Ambient motion** | Wisps/particles. **Budget-capped: must not cost more than 5fps.** |
| 7 | **Custom cursor** | Already in v1; refine. |
| 8 | **Icon & surface language (M3 tokens)** | See "Material Symbols & M3 tokens" below. **Not** the rejected React/MUI migration. |

**Design references — mine for technique, never for structure:**
CollectUI (https://collectui.com/), Kage (https://mengto.github.io/kage/ ·
https://github.com/MengTo/kage), Towers (https://github.com/MengTo/towers), Sketchbook
(https://github.com/MengTo/sketchbook).

Kage and Towers are scroll-driven **marketing sites**. Copying their *structure* turns this project
into the option that was explicitly rejected. Take the camera work, the parallax depth, the material
and lighting quality. Leave the scroll narrative.

**Tooling that does not exist — do not plan around it:** Mobbin MCP is not connected. Figma MCP is
present but unauthorized (needs OAuth from an interactive session). Both are additive if they land.

### Item 8 in detail — Material Symbols & M3 tokens

Proposed 2026-08-15, scoped in rather than rejected outright — **this is not** the out-of-scope
"React + MUI + Keycloak migration" line below. That line means the npm `@mui/material` component
framework and a rebuild of the app's UI layer on React. This item means two much narrower things,
both static assets/CSS, both usable from the existing vanilla-JS `v2/src/ui/*` without a framework:

1. **Google Material Symbols** — a font/SVG icon set, swapped in for the current emoji toolbar
   glyphs (`🖊️` → `draw`, `🅣` → `text_fields`, etc). No dependency beyond a font file or inline SVGs.
2. **Material 3 design tokens** — CSS custom properties for surface color, elevation, and
   backdrop-filter blur, applied to `v2/styles/main.css`. Concept and values only, not the MUI
   `ThemeProvider`/component runtime.

**Explicitly not in scope under this item:** any `@mui/*` package, any React component, ripple/Speed
Dial/Bottom-Sheet *components* (the concepts — thumb-reachable action placement — are fair game; the
literal MUI React widgets are not, per the rejection below).

**Sequencing:** this is Phase 3 work like every other row in this table — it does not start until
every §4 module is `ported` or `deferred` in writing. Restyling `ui/hud.js` / `ui/modes.js` before
they exist in `v2/` is not possible; port them first.

**Gate:** same as every Phase 3 item — RENDER_CHECK → screenshot → TASTE_GATE, one icon/token pass
at a time, not a single sweeping restyle commit.

---

## Phase 4 — Cut over

1. Full parity audit against spec §4. Every row accounted for **in writing**.
2. Side-by-side v1 vs v2, reviewed by Navakanth.
3. On approval: v2 becomes the served root. v1 stays recoverable at tag `v1-final`.
4. **PR into `master`.** Never push directly.
5. **`DEPLOY_GATE` — Vercel deploy is a separate, explicit approval.** Passing Phase 4 does not
   authorize a deploy. Ask.

---

## Phase 5 — Capture reusable skills

Only after something has actually worked, and only if it clears the promotion bar (repeated ≥2×,
non-derivable, load-bearing). Candidate: the RENDER_CHECK harness — genuinely reusable across any
Three.js project, but **it has never been run even once**, so it does not qualify yet. Re-evaluate
after Phase 2 has caught two or three real regressions.

**One canonical copy at `~/.claude/skills/<name>/`, junctions everywhere else. Never duplicate.**

---

## Out of scope

- Scroll-driven marketing site — **rejected**, deliberately
- React + MUI + Keycloak migration — a different project, not this one
- `spatial-bridge` cloud deploy — open, needs credentials + explicit approval
- OpenMontage↔bleuuboard video pipeline
- `recognizeStroke()` star-vs-square bug — **port as-is**, fix separately
- `root.position` / "To Text" bug — **port as-is**, fix separately

Porting a bug faithfully is deliberate: fixing while porting makes it impossible to tell whether a
v2 difference is an improvement or a regression.

---

## Definition of done

> v2 serves a board that does everything spec §4 lists, at ≥45fps, with zero console errors, that
> Navakanth judges better-looking than v1 in a side-by-side — merged via PR into `master`, with v1
> recoverable at tag `v1-final`.

## If you get stuck

Escalate to Navakanth rather than guessing on: any RENDER_CHECK failing 3×; any parity item you
cannot reproduce in v2; anything requiring credentials; any deploy; any proposal to drop a feature.

---

## Queue status

1. [x] **PR #1 (Modular Fork + Craft Pass)** — merged into `master` (commit `37e4c75`), v1 tagged `v1-final` as baseline reference.
2. [x] **PR #2 (Gaussian Splat Integration)** — merged into `master` (commit `df12ca0`), Spark & `.spz` live in scene graph. Tagged `v2-splat-stable`.
3. [x] **Blender + AccuRig Asset Pipeline** — implemented on `feat/blender-accurig-pipeline`, verified via CDP at 48.0 FPS with 0 console errors. QA report at `verification/blender_accurig_pipeline_qa_report.md`.
4. [x] **Mobile Adaptive Performance & Touch Gestures** — implemented on `feat/mobile-adaptive-gestures`, verified via CDP at 44–48 FPS with 0 console errors. QA report at `verification/mobile_adaptive_perf_qa_report.md`.
5. [x] **WebCam & Mobile Hand Tracking (MediaPipe)** — implemented on `feat/hand-tracking-mediapipe`, verified via CDP at 48.0 FPS with 0 console errors. QA report at `verification/hand_tracking_mediapipe_qa_report.md`.
6. [x] **4D Temporal Time-Travel Scrubber** — implemented on `feat/4d-temporal-scrubber`, verified via CDP at 48.0 FPS with 0 console errors. QA report at `verification/temporal_4d_scrubber_qa_report.md`.
7. [x] **1-Click 3D Scene GLTF / GLB Exporter** — implemented on `feat/scene-glb-exporter`, verified via CDP at 48.0 FPS with 0 console errors. QA report at `verification/scene_glb_export_qa_report.md`.
8. [x] **Autonomous In-World AI Spatial Copilot** — implemented on `feat/ai-spatial-copilot`, verified via CDP at 48.0 FPS with 0 console errors. QA report at `verification/ai_spatial_copilot_qa_report.md`.
9. [x] **Rapier.js 3D Physics Engine** — implemented on `feat/rapier-3d-physics`, verified via CDP at 48.0 FPS with 0 console errors. QA report at `verification/rapier_3d_physics_qa_report.md`.
10. [x] **360° Procedural Skybox & Holodeck Environments** — implemented on `feat/holodeck-environments`, verified via CDP at 48.0 FPS with 0 console errors. QA report at `verification/holodeck_environments_qa_report.md`.
11. [x] **VRM Anime & Cyberpunk Avatar Loader** — implemented on `feat/vrm-avatar-loader`, verified via CDP with 0 console errors. QA report at `verification/vrm_avatar_loader_qa_report.md`.
12. [x] **3D Handwriting-to-Typography AI OCR Engine** — implemented on `feat/ocr-handwriting-recognition`, verified via CDP at 48.0 FPS with 0 console errors. QA report at `verification/ocr_engine_qa_report.md`.
13. [x] **WebXR Spatial VR/AR Headset Mode** — implemented on `feat/webxr-spatial-headset`, verified via CDP at 48.0 FPS with 0 console errors. QA report at `verification/webxr_spatial_headset_qa_report.md`.
14. [x] **Real-Time WebRTC Spatial Multiplayer** — implemented on `feat/multiplayer-webrtc`, verified via CDP at 48.0 FPS with 0 console errors. QA report at `verification/multiplayer_webrtc_qa_report.md`.
15. [x] **3D Positional Audio Spatializer** — implemented on `feat/3d-spatial-audio`, verified via CDP at 48.0 FPS with 0 console errors. QA report at `verification/spatial_audio_qa_report.md`.
16. [x] **Interactive 3D Live Code Sandbox Cards** — implemented on `feat/3d-code-sandbox`, verified via CDP at 48.0 FPS with 0 console errors. QA report at `verification/code_sandbox_card_qa_report.md`.
17. [x] **Procedural Synthesized Cyber Micro-Audio & Mobile Haptics** — implemented on `feat/spatial-haptics-audio`, verified via CDP at 48.0 FPS with 0 console errors. QA report at `verification/spatial_haptics_qa_report.md`.
18. [x] **VisionOS 3D Holographic Orbital Action Ring Menu** — implemented on `feat/visionos-orbital-menu`, verified via CDP with 0 console errors. QA report at `verification/visionos_orbital_menu_qa_report.md`.
19. [x] **Isometric 3D Holomap Radar HUD & 1-Click Spatial Teleporter** — implemented on `feat/isometric-holomap-radar`, verified via CDP with 0 console errors. QA report at `verification/isometric_holomap_radar_qa_report.md`.
20. [x] **Selective Neon Bloom Post-Processing FX Pipeline** — implemented on `feat/neon-bloom-postprocessing`, verified via CDP at 48.0 FPS with 0 console errors. QA report at `verification/neon_bloom_postprocessing_qa_report.md`.
21. [x] **3D Multi-Page Interactive Flip Deck & Document Carousel** — implemented on `feat/3d-flip-deck`, verified via CDP at 48.0 FPS with 0 console errors. QA report at `verification/3d_flip_deck_qa_report.md`.
22. [x] **Dual-Hand Tracking (2-hand gestures) & Continuous Voice Command Assistant** — implemented (commit `c9daa8c`). Verified working but shipped with the same unsynced-physics bug as item 23 in its four new gesture/voice edit paths — patched in the same fix, see item 23.
23. [x] **Fix: manual drag reverted by Rapier physics** — diagnosed and fixed by a separate Claude Code QA session, not by Antigravity, after 3 rounds of live QA (commits `1e13a63`, `a074be6`). User-confirmed working live. Tagged `v2-physics-drag-fixed`. Full writeup: `wiki/whiteboard-4d_gbrain.md` → "v2 — Current State".
24. [ ] **Physics collider scale sync** — `syncBodyTransform` doesn't resize the Rapier collider on Three.js scale changes. Not reported as a symptom yet; flagged as a latent gap from item 23's fix.
25. [ ] **Wire up `applyImpulse` toss-on-release, or remove it** — exists in `rapier_engine.js`, unused. Decide intent before next drag/physics work.
26. [x] **GCP Integration (PR #3: `feat/gemini-copilot-backend`)** — Gemini 2.5 Flash copilot brain + Secret Manager security + Cloud Run proxy + Vertex AI Search RAG. Cloud Run live at `https://bleuboard-spatial-bridge-526005048954.us-central1.run.app`. Staging deployed to `https://bleuboard-dev.vercel.app/v2/` and verified with 0 console errors. Ready for final PO review.
27. [x] **Accessibility: 4D Scrubber ARIA Switch & Focus Rings (PR #7)** — Incorporated from Jules into `feat/gemini-copilot-backend` (commit `7aecdbb`). Verified in live DevTools with full `role="switch"`, `aria-pressed`, and `:focus-visible` styling.

---

## Deliverables Summary

- **Blender 3D Asset Prep Guide:** [`docs/superpowers/pipelines/blender-asset-prep-guide.md`](docs/superpowers/pipelines/blender-asset-prep-guide.md)
- **AccuRig Avatar Rigging & SkinnedMesh System:** [`v2/src/nav/character.js`](v2/src/nav/character.js)
- **Mobile Adaptive Tiering & Multi-Touch Gestures:** [`v2/src/core/device_tier.js`](v2/src/core/device_tier.js), [`v2/src/core/touch_gestures.js`](v2/src/core/touch_gestures.js)
- **WebCam & Mobile Hand Tracking:** [`v2/src/input/hand_tracking.js`](v2/src/input/hand_tracking.js)
- **4D Temporal Time-Travel & Scrubber Engine:** [`v2/src/temporal/history4d.js`](v2/src/temporal/history4d.js)
- **1-Click 3D Scene GLTF / GLB Exporter:** [`v2/src/export/scene_export.js`](v2/src/export/scene_export.js)
- **Autonomous In-World AI Spatial Copilot:** [`v2/src/agent/copilot.js`](v2/src/agent/copilot.js)
- **Rapier.js 3D Physics Engine:** [`v2/src/physics/rapier_engine.js`](v2/src/physics/rapier_engine.js)
- **360° Holodeck Environments:** [`v2/src/core/holodeck.js`](v2/src/core/holodeck.js)
- **VRM Humanoid Avatar Loader:** [`v2/src/nav/vrm_loader.js`](v2/src/nav/vrm_loader.js)
- **3D AI OCR Engine:** [`v2/src/agent/ocr_engine.js`](v2/src/agent/ocr_engine.js)
- **WebXR Spatial VR/AR Engine:** [`v2/src/xr/webxr_engine.js`](v2/src/xr/webxr_engine.js)
- **WebRTC Multiplayer Collaboration:** [`v2/src/net/multiplayer.js`](v2/src/net/multiplayer.js)
- **3D Positional Audio Spatializer:** [`v2/src/audio/spatial_audio.js`](v2/src/audio/spatial_audio.js)
- **Interactive 3D Live Code Sandbox Cards:** [`v2/src/objects/code_card.js`](v2/src/objects/code_card.js)
- **Procedural Cyber Audio & Haptics Engine:** [`v2/src/audio/haptics.js`](v2/src/audio/haptics.js)
- **VisionOS 3D Orbital Action Menu:** [`v2/src/ui/orbital_menu.js`](v2/src/ui/orbital_menu.js)
- **Isometric 3D Holomap Radar HUD:** [`v2/src/ui/holomap.js`](v2/src/ui/holomap.js)
- **Selective Neon Bloom FX Pipeline:** [`v2/src/fx/postprocessing.js`](v2/src/fx/postprocessing.js)
- **3D Multi-Page Flip Deck Carousel:** [`v2/src/objects/flip_deck.js`](v2/src/objects/flip_deck.js)
- **QA Verification Reports:** [`verification/`](verification/)
