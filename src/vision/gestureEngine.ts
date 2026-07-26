// Turns raw per-frame MediaPipe hand landmarks into smoothed, render-ready
// HandVFXState objects, including pinch-gesture -> effect selection and
// exponential smoothing so the visuals feel stable rather than jittery.

import {
  EffectType,
  FINGER_TO_EFFECT,
  FingerId,
  type HandVFXState,
  type Handedness,
  type NormalizedLandmark,
  createEmptyHandState,
} from './types';
import {
  LM,
  clamp,
  computeHandBasis,
  lerp,
  normalizedPinchDistance,
  palmCenter,
  palmWidth,
} from './handGeometry';

export interface RawHandFrame {
  landmarks: NormalizedLandmark[];
  handedness: Handedness;
}

// Pinch thresholds, expressed in units of "palm width" so they scale
// naturally with distance-to-camera.
const PINCH_ON = 0.55; // distance below this => finger considered pinched
const PINCH_OFF = 0.75; // must exceed this to release (hysteresis avoids flicker)
const PINCH_INTENSITY_NEAR = 0.18; // distance at/under which intensity saturates to 1
const PINCH_INTENSITY_FAR = PINCH_ON; // distance at which intensity is ~0

const POS_SMOOTH = 0.35; // higher = snappier, lower = smoother
const ROT_SMOOTH = 0.25;
const SCALE_SMOOTH = 0.2;
const INTENSITY_SMOOTH = 0.3;
const FACING_SMOOTH = 0.2;
const FADE_IN = 0.18;
const FADE_OUT = 0.1;

const FINGER_TIPS: Record<FingerId, number> = {
  [FingerId.INDEX]: LM.INDEX_TIP,
  [FingerId.MIDDLE]: LM.MIDDLE_TIP,
  [FingerId.RING]: LM.RING_TIP,
  [FingerId.PINKY]: LM.PINKY_TIP,
};

// Reference apparent-size range (fraction of frame width the palm spans) used
// to map hand-to-camera distance into an overlay scale multiplier.
const SIZE_NEAR = 0.34; // very close to camera
const SIZE_FAR = 0.09; // far from camera
const SCALE_AT_NEAR = 1.6;
const SCALE_AT_FAR = 0.55;

function angleLerp(a: number, b: number, t: number): number {
  let diff = b - a;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

/** Tracks a persistent gesture state for ONE hand slot across frames. */
export class HandGestureTracker {
  readonly slot: number;
  state: HandVFXState;
  private pinchedFinger: FingerId | null = null;

  constructor(slot: number) {
    this.slot = slot;
    this.state = createEmptyHandState(slot);
  }

  /** Call once per frame with this slot's detection (or null if hand lost). */
  update(frame: RawHandFrame | null, dt: number): HandVFXState {
    const s = this.state;

    if (!frame) {
      s.present = false;
      s.intensity = lerp(s.intensity, 0, FADE_OUT);
      s.activeFade = lerp(s.activeFade, 0, FADE_OUT);
      if (s.activeFade < 0.01) {
        s.effect = EffectType.NONE;
        this.pinchedFinger = null;
      }
      return s;
    }

    const { landmarks, handedness } = frame;
    s.present = true;
    s.handedness = handedness;

    const pw = palmWidth(landmarks);
    const center = palmCenter(landmarks);
    const basis = computeHandBasis(landmarks, handedness === 'Right');

    // --- Position (image-space UV, y-down) ---
    s.center.x = lerp(s.center.x, center.x, POS_SMOOTH);
    s.center.y = lerp(s.center.y, center.y, POS_SMOOTH);

    // --- In-plane rotation (roll) ---
    s.rotation = angleLerp(s.rotation, basis.roll, ROT_SMOOTH);

    // --- Facing (3D orientation: palm vs back of hand vs edge-on) ---
    s.facing = lerp(s.facing, basis.facing, FACING_SMOOTH);

    // --- Scale from apparent distance-to-camera ---
    const t = clamp((pw - SIZE_FAR) / (SIZE_NEAR - SIZE_FAR), 0, 1);
    const targetScale = lerp(SCALE_AT_FAR, SCALE_AT_NEAR, t) * pw * 3.1;
    s.scale = lerp(s.scale, targetScale, SCALE_SMOOTH);

    // --- Pinch distances per finger ---
    const distances: Record<FingerId, number> = {
      index: normalizedPinchDistance(landmarks, FINGER_TIPS.index, pw),
      middle: normalizedPinchDistance(landmarks, FINGER_TIPS.middle, pw),
      ring: normalizedPinchDistance(landmarks, FINGER_TIPS.ring, pw),
      pinky: normalizedPinchDistance(landmarks, FINGER_TIPS.pinky, pw),
    };
    s.pinchDistances = distances;

    // --- Determine which finger (if any) is currently pinched, with hysteresis ---
    let activeFinger: FingerId | null = this.pinchedFinger;
    if (activeFinger) {
      // Release only when it clearly separates.
      if (distances[activeFinger] > PINCH_OFF) {
        activeFinger = null;
      }
    }
    if (!activeFinger) {
      // Look for the closest finger below the ON threshold.
      let best: FingerId | null = null;
      let bestDist = PINCH_ON;
      (Object.keys(distances) as FingerId[]).forEach((f) => {
        if (distances[f] < bestDist) {
          bestDist = distances[f];
          best = f;
        }
      });
      activeFinger = best;
    }
    this.pinchedFinger = activeFinger;

    const targetEffect = activeFinger ? FINGER_TO_EFFECT[activeFinger] : EffectType.NONE;
    const willBeActive = targetEffect !== EffectType.NONE;

    // Switch immediately when turning on or changing finger; when turning
    // fully off, keep the outgoing effect selected so the fade-out plays on
    // the correct shader path, then clear once fully faded.
    if (willBeActive && targetEffect !== s.effect) {
      s.effect = targetEffect;
    }

    const fadeTarget = willBeActive ? 1 : 0;
    s.activeFade = lerp(s.activeFade, fadeTarget, willBeActive ? FADE_IN : FADE_OUT);
    if (!willBeActive && s.activeFade < 0.01) {
      s.effect = EffectType.NONE;
    }

    // --- Intensity from pinch tightness of the active finger ---
    const activeDist = activeFinger ? distances[activeFinger] : PINCH_INTENSITY_FAR;
    const rawIntensity = 1 - clamp(
      (activeDist - PINCH_INTENSITY_NEAR) / (PINCH_INTENSITY_FAR - PINCH_INTENSITY_NEAR),
      0,
      1
    );
    s.intensity = lerp(s.intensity, willBeActive ? rawIntensity : 0, INTENSITY_SMOOTH);

    void dt;
    return s;
  }
}
