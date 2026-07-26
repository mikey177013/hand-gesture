// Thin wrapper around MediaPipe Tasks Vision HandLandmarker configured for
// low-latency, GPU-accelerated, two-hand video tracking.

import {
  FilesetResolver,
  HandLandmarker,
  type HandLandmarkerResult,
} from '@mediapipe/tasks-vision';

const WASM_BASE =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.35/wasm';
const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

let sharedLandmarker: HandLandmarker | null = null;
let loadingPromise: Promise<HandLandmarker> | null = null;

export async function loadHandLandmarker(): Promise<HandLandmarker> {
  if (sharedLandmarker) return sharedLandmarker;
  if (loadingPromise) return loadingPromise;

  loadingPromise = (async () => {
    const vision = await FilesetResolver.forVisionTasks(WASM_BASE);
    const landmarker = await HandLandmarker.createFromOptions(vision, {
      baseOptions: {
        modelAssetPath: MODEL_URL,
        delegate: 'GPU',
      },
      runningMode: 'VIDEO',
      numHands: 2,
      minHandDetectionConfidence: 0.55,
      minHandPresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });
    sharedLandmarker = landmarker;
    return landmarker;
  })().catch(async (err) => {
    // GPU delegate can fail on some browsers/drivers; retry on CPU.
    console.warn('GPU delegate failed, falling back to CPU delegate', err);
    const vision = await FilesetResolver.forVisionTasks(WASM_BASE);
    const landmarker = await HandLandmarker.createFromOptions(vision, {
      baseOptions: {
        modelAssetPath: MODEL_URL,
        delegate: 'CPU',
      },
      runningMode: 'VIDEO',
      numHands: 2,
      minHandDetectionConfidence: 0.55,
      minHandPresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });
    sharedLandmarker = landmarker;
    return landmarker;
  });

  return loadingPromise;
}

export function detectForVideo(
  landmarker: HandLandmarker,
  video: HTMLVideoElement,
  timestampMs: number
): HandLandmarkerResult {
  return landmarker.detectForVideo(video, timestampMs);
}

export function disposeHandLandmarker(): void {
  sharedLandmarker?.close();
  sharedLandmarker = null;
  loadingPromise = null;
}
