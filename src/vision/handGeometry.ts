// Geometric analysis of a single MediaPipe hand landmark set.
// We work in normalized image space (x,y in [0,1], y-down) with z as MediaPipe
// reports it (relative depth to the wrist, roughly same scale as x, negative
// = closer to camera). To build a meaningful 3D basis we rescale z by the
// approximate on-screen hand width so that all three axes share comparable
// units, then derive the palm's normal vector via cross product. This lets us
// estimate full 3D orientation (yaw/pitch/roll-ish "facing" + in-plane roll)
// without needing the separate metric "world landmarks" stream.

import type { NormalizedLandmark } from './types';

// MediaPipe Hands 21-point topology indices.
export const LM = {
  WRIST: 0,
  THUMB_CMC: 1,
  THUMB_MCP: 2,
  THUMB_IP: 3,
  THUMB_TIP: 4,
  INDEX_MCP: 5,
  INDEX_PIP: 6,
  INDEX_DIP: 7,
  INDEX_TIP: 8,
  MIDDLE_MCP: 9,
  MIDDLE_PIP: 10,
  MIDDLE_DIP: 11,
  MIDDLE_TIP: 12,
  RING_MCP: 13,
  RING_PIP: 14,
  RING_DIP: 15,
  RING_TIP: 16,
  PINKY_MCP: 17,
  PINKY_PIP: 18,
  PINKY_DIP: 19,
  PINKY_TIP: 20,
} as const;

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export function sub(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}
export function add(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}
export function scale(a: Vec3, s: number): Vec3 {
  return { x: a.x * s, y: a.y * s, z: a.z * s };
}
export function dot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}
export function cross(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}
export function length(a: Vec3): number {
  return Math.sqrt(dot(a, a));
}
export function normalize(a: Vec3): Vec3 {
  const l = length(a) || 1e-6;
  return scale(a, 1 / l);
}
export function dist2D(a: Vec3, b: Vec3): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}
export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}
export function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

/** Approximate on-screen hand "size" used to normalize distances & derive scale/depth. */
export function palmWidth(lm: NormalizedLandmark[]): number {
  return dist2D(lm[LM.INDEX_MCP], lm[LM.PINKY_MCP]) || 1e-4;
}

export function palmCenter(lm: NormalizedLandmark[]): Vec3 {
  const idxs = [LM.WRIST, LM.INDEX_MCP, LM.MIDDLE_MCP, LM.RING_MCP, LM.PINKY_MCP];
  let x = 0,
    y = 0,
    z = 0;
  for (const i of idxs) {
    x += lm[i].x;
    y += lm[i].y;
    z += lm[i].z;
  }
  const n = idxs.length;
  return { x: x / n, y: y / n, z: z / n };
}

export interface HandBasis {
  /** Unit vector across the palm, MCP(index)->MCP(pinky), in rescaled space. */
  right: Vec3;
  /** Unit vector along the palm, wrist->middle MCP, in rescaled space. */
  up: Vec3;
  /** Palm normal (points out of the palm face). */
  normal: Vec3;
  /** In-plane roll angle (screen space), radians, atan2 of the index->pinky axis. */
  roll: number;
  /**
   * Facing factor: +1 palm fully facing camera, -1 back of hand facing camera,
   * 0 edge-on (side profile). Derived from normal.z sign/magnitude.
   */
  facing: number;
  size: number;
}

/**
 * Build an orientation basis from raw landmarks.
 * `mirrored` should be true when the video/canvas is displayed mirrored
 * (selfie view) so handedness-based axis flips stay visually consistent.
 */
export function computeHandBasis(
  lm: NormalizedLandmark[],
  isRightHand: boolean
): HandBasis {
  const w = palmWidth(lm);
  const z = (v: NormalizedLandmark): Vec3 => ({ x: v.x, y: v.y, z: v.z * 1 });

  // Rescale z into the same unit family as x/y (both already normalized 0..1
  // by frame width/height respectively; MediaPipe's z uses roughly the x scale).
  const wrist = z(lm[LM.WRIST]);
  const indexMcp = z(lm[LM.INDEX_MCP]);
  const pinkyMcp = z(lm[LM.PINKY_MCP]);
  const middleMcp = z(lm[LM.MIDDLE_MCP]);

  const across = sub(pinkyMcp, indexMcp); // index -> pinky
  const along = sub(middleMcp, wrist); // wrist -> middle mcp

  let normal = normalize(cross(along, across));
  // For a right hand, this cross product convention yields a normal that
  // points OUT of the palm when the palm faces the camera; for the left hand
  // the handedness flips the sign, so correct it to keep "facing" consistent.
  if (!isRightHand) normal = scale(normal, -1);

  const roll = Math.atan2(across.y, across.x);

  // normal.z in this space: camera looks down +z (MediaPipe image z: negative
  // is closer to camera). A palm facing the camera has its normal pointing
  // toward negative z (toward viewer). We map that to facing = +1.
  const facing = clamp(-normal.z * 3.2, -1, 1);

  return {
    right: normalize(across),
    up: normalize(along),
    normal,
    roll,
    facing,
    size: w,
  };
}

/** Euclidean distance between thumb tip and a fingertip, normalized by palm width. */
export function normalizedPinchDistance(
  lm: NormalizedLandmark[],
  tipIndex: number,
  palmW: number
): number {
  const d = Math.hypot(
    lm[LM.THUMB_TIP].x - lm[tipIndex].x,
    lm[LM.THUMB_TIP].y - lm[tipIndex].y,
    (lm[LM.THUMB_TIP].z - lm[tipIndex].z) * 0.5
  );
  return d / palmW;
}
