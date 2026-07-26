# GestureFX — Hand-Gesture-Controlled AR/VFX

A browser-based, real-time AR/VFX experience that tracks both of your hands
with **MediaPipe Hand Landmarker** and drives fully custom **WebGL/Three.js**
shader overlays with your fingers — no shapes, just futuristic filters
layered directly onto your live webcam feed, in the style of viral
Instagram/TikTok camera effects.

## Gestures

| Gesture | Effect |
| --- | --- |
| 👍🤏☝️ Thumb + Index | **Crimson Veil** — pulsing semi-transparent red overlay |
| 👍🤏🖕 Thumb + Middle | **Glitch Storm** — real-time RGB-split glitch/block distortion |
| 👍🤏💍 Thumb + Ring | **Chroma Split** — chromatic-aberration / digital tear effect |
| 👍🤏🤙 Thumb + Pinky | **Holo Scan** — holographic neon scanline effect |

Switch effects live by simply changing which finger touches your thumb — both
hands are tracked independently and can each drive their own overlay at the
same time.

### Live hand-pose control

- **Hand position** → moves the overlay's anchor point.
- **Hand rotation (roll)** → rotates the overlay in-plane with your wrist.
- **Distance between thumb & finger** → controls effect intensity/strength
  (pinch tighter = stronger).
- **Distance from camera** → apparent hand size scales the overlay up/down.
- **3D hand orientation** (palm → edge-on → back of hand) → estimated from
  the hand landmark geometry (cross product of the palm plane) and used to
  squash/stretch the overlay mask so it "turns" naturally with your hand.

All landmark math uses MediaPipe's per-landmark `x, y, z` output (2.5D/3D)
rather than flat 2D screen coordinates, so orientation and depth genuinely
drive the visuals.

## Tech stack

- **React 19 + TypeScript + Vite** — app shell & build tooling.
- **@mediapipe/tasks-vision `HandLandmarker`** — GPU-accelerated, WASM-based
  two-hand landmark tracking running in `VIDEO` mode directly against the
  `<video>` element (model + WASM runtime loaded from a CDN, no large binary
  assets checked into the repo).
- **Three.js `WebGLRenderer` + a single custom `ShaderMaterial`** — the
  webcam feed is drawn as a `VideoTexture` and every visual effect (red
  veil, glitch, chroma split, hologram) is implemented as GLSL in
  [`src/vfx/shaders/fragment.glsl.ts`](src/vfx/shaders/fragment.glsl.ts),
  parameterized per-hand (position, rotation, scale, intensity, 3D facing,
  fade-in/out) via uniforms updated every frame.

## Project structure

```
src/
  vision/
    types.ts            # Shared types & the finger → effect mapping
    handGeometry.ts      # Landmark math: palm basis, roll, 3D "facing", pinch distances
    gestureEngine.ts      # Per-hand smoothing + pinch hysteresis + effect selection
    handTracker.ts        # MediaPipe HandLandmarker loader/wrapper (GPU w/ CPU fallback)
  vfx/
    VFXEngine.ts           # Three.js renderer/scene/uniform plumbing
    shaders/
      vertex.glsl.ts
      fragment.glsl.ts     # All 4 VFX overlays implemented as GLSL
  hooks/
    useHandVFX.ts          # Orchestrates camera + tracker + engine + React state
  components/
    GestureHUD.tsx          # Live gesture legend + per-hand telemetry
    StatusOverlay.tsx       # Camera permission / model loading / error states
  App.tsx
```

## Running locally

```bash
npm install
npm run dev
```

Open the printed local URL in a modern desktop browser (Chrome/Edge
recommended for the best WebGL + WASM SIMD + GPU delegate support) and grant
camera permission.

## Build

```bash
npm run build   # tsc -b && vite build -> dist/
npm run preview # serve the production build locally
```

## Deploying to Vercel

This is a static Vite build, so it deploys to Vercel with zero extra
configuration (a `vercel.json` is included with the Vite build/output
settings and an SPA rewrite):

1. Push this repo to GitHub (already wired to `origin`).
2. In Vercel, "Import Project" from the GitHub repo.
3. Framework preset: **Vite**. Build command `npm run build`, output
   directory `dist` (auto-detected from `vercel.json`).
4. Deploy. The app requires HTTPS for camera access — Vercel serves HTTPS by
   default, so `getUserMedia` will work out of the box.

## Notes & tuning

- Pinch thresholds, smoothing factors, and the near/far scale mapping all
  live as constants at the top of `src/vision/gestureEngine.ts` — tweak them
  there if you want snappier or more forgiving pinch detection.
- The MediaPipe WASM runtime and `hand_landmarker.task` model are streamed
  from Google's/jsDelivr's CDN at runtime (see `src/vision/handTracker.ts`)
  to keep the repository small; no camera video or personal data ever
  leaves the browser — detection runs fully client-side.
- GPU delegate is requested first; if unsupported by the browser/driver it
  automatically falls back to the CPU delegate.
