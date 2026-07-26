// Core type definitions for the hand-gesture AR/VFX engine.

/** Normalized image-space landmark (x,y,z in [0,1] roughly, z relative depth). */
export interface NormalizedLandmark {
  x: number;
  y: number;
  z: number;
}

/** Real-world metric landmark (meters, origin at hand geometric center). */
export interface WorldLandmark {
  x: number;
  y: number;
  z: number;
}

export type Handedness = 'Left' | 'Right';

/** The five overlay effects the system can drive. NONE means passthrough video. */
export const EffectType = {
  NONE: 0,
  RED_PULSE: 1,
  GLITCH: 2,
  CHROMA: 3,
  HOLOGRAM: 4,
} as const;
export type EffectType = (typeof EffectType)[keyof typeof EffectType];

export const EFFECT_NAMES: Record<EffectType, string> = {
  [EffectType.NONE]: 'IDLE',
  [EffectType.RED_PULSE]: 'CRIMSON VEIL',
  [EffectType.GLITCH]: 'GLITCH STORM',
  [EffectType.CHROMA]: 'CHROMA SPLIT',
  [EffectType.HOLOGRAM]: 'HOLO SCAN',
};

/** Which finger is pinching the thumb, mapped 1:1 to an EffectType. */
export const FingerId = {
  INDEX: 'index',
  MIDDLE: 'middle',
  RING: 'ring',
  PINKY: 'pinky',
} as const;
export type FingerId = (typeof FingerId)[keyof typeof FingerId];

export const FINGER_TO_EFFECT: Record<FingerId, EffectType> = {
  [FingerId.INDEX]: EffectType.RED_PULSE,
  [FingerId.MIDDLE]: EffectType.GLITCH,
  [FingerId.RING]: EffectType.CHROMA,
  [FingerId.PINKY]: EffectType.HOLOGRAM,
};

/** Fully resolved, smoothed, render-ready state for a single tracked hand. */
export interface HandVFXState {
  id: number; // slot 0 or 1
  present: boolean;
  handedness: Handedness | null;
  /** Overlay anchor in normalized UV space (0..1, image space, NOT mirrored). */
  center: { x: number; y: number };
  /** In-plane (screen) roll rotation of the palm, radians. */
  rotation: number;
  /** Overlay radius in UV units, driven by apparent hand size (distance to camera). */
  scale: number;
  /** 0..1 pinch tightness -> effect intensity. */
  intensity: number;
  /** -1 (back of hand facing camera) .. 0 (side) .. 1 (palm facing camera). */
  facing: number;
  /** Smoothed 0..1 activation fade for the currently selected effect. */
  activeFade: number;
  /** Currently selected effect (NONE if no finger is pinched). */
  effect: EffectType;
  /** Raw pinch distances (normalized by palm width) per finger, for debug/HUD. */
  pinchDistances: Record<FingerId, number>;
}

export function createEmptyHandState(id: number): HandVFXState {
  return {
    id,
    present: false,
    handedness: null,
    center: { x: 0.5, y: 0.5 },
    rotation: 0,
    scale: 0.25,
    intensity: 0,
    facing: 0,
    activeFade: 0,
    effect: EffectType.NONE,
    pinchDistances: { index: 1, middle: 1, ring: 1, pinky: 1 },
  };
}
