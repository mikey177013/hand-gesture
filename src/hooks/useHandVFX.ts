import { useEffect, useRef, useState } from 'react';
import type { HandLandmarkerResult } from '@mediapipe/tasks-vision';
import { detectForVideo, loadHandLandmarker } from '../vision/handTracker';
import { HandGestureTracker } from '../vision/gestureEngine';
import type { Handedness, HandVFXState, NormalizedLandmark } from '../vision/types';
import { VFXEngine } from '../vfx/VFXEngine';

export type EngineStatus =
  | 'idle'
  | 'requesting-camera'
  | 'loading-model'
  | 'running'
  | 'camera-error'
  | 'model-error';

export interface UseHandVFXResult {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  status: EngineStatus;
  errorMessage: string | null;
  hands: HandVFXState[];
  fps: number;
}

const MAX_HANDS = 2;

export function useHandVFX(): UseHandVFXResult {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<VFXEngine | null>(null);
  const trackersRef = useRef<HandGestureTracker[]>(
    Array.from({ length: MAX_HANDS }, (_, i) => new HandGestureTracker(i))
  );
  const streamRef = useRef<MediaStream | null>(null);

  const [status, setStatus] = useState<EngineStatus>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [hands, setHands] = useState<HandVFXState[]>(
    trackersRef.current.map((t) => t.state)
  );
  const [fps, setFps] = useState(0);

  useEffect(() => {
    let cancelled = false;
    let lastVideoTime = -1;
    let lastFrameTs = performance.now();
    let fpsAccum = 0;
    let fpsFrames = 0;
    let fpsTimer = performance.now();

    async function setup() {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (!video || !canvas) return;

      setStatus('requesting-camera');
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            width: { ideal: 1280 },
            height: { ideal: 720 },
            facingMode: 'user',
          },
          audio: false,
        });
      } catch (err) {
        if (cancelled) return;
        setStatus('camera-error');
        setErrorMessage(
          err instanceof Error
            ? `Camera access failed: ${err.message}`
            : 'Camera access was denied or unavailable.'
        );
        return;
      }
      if (cancelled) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      streamRef.current = stream;
      video.srcObject = stream;
      await video.play().catch(() => undefined);

      setStatus('loading-model');
      let landmarker;
      try {
        landmarker = await loadHandLandmarker();
      } catch (err) {
        if (cancelled) return;
        setStatus('model-error');
        setErrorMessage(
          err instanceof Error
            ? `Hand tracking model failed to load: ${err.message}`
            : 'Hand tracking model failed to load.'
        );
        return;
      }
      if (cancelled) return;

      const engine = new VFXEngine(canvas);
      engineRef.current = engine;
      engine.attachVideo(video);
      engine.setMirror(true);

      const resize = () => {
        const rect = canvas.parentElement?.getBoundingClientRect();
        const w = rect?.width ?? window.innerWidth;
        const h = rect?.height ?? window.innerHeight;
        engine.resize(w, h);
      };
      resize();
      window.addEventListener('resize', resize);

      const onFrame = () => {
        const now = performance.now();
        const dt = (now - lastFrameTs) / 1000;
        lastFrameTs = now;

        fpsAccum += dt;
        fpsFrames += 1;
        if (now - fpsTimer > 500) {
          setFps(fpsFrames / fpsAccum);
          fpsAccum = 0;
          fpsFrames = 0;
          fpsTimer = now;
        }

        if (video.readyState < 2 || video.videoWidth === 0) return;
        engine.setAspect(video.videoWidth, video.videoHeight);

        let result: HandLandmarkerResult | null = null;
        if (video.currentTime !== lastVideoTime) {
          lastVideoTime = video.currentTime;
          result = detectForVideo(landmarker, video, now);
        }

        const trackers = trackersRef.current;
        if (result) {
          // Slot assignment: prefer stable handedness-based slotting so the
          // same physical hand keeps driving the same overlay slot across
          // frames even if detection order changes.
          const bySlot: ({ landmarks: NormalizedLandmark[]; handedness: Handedness } | null)[] = [
            null,
            null,
          ];

          const leftIdx = result.handedness.findIndex(
            (h) => h[0]?.categoryName === 'Left'
          );
          const rightIdx = result.handedness.findIndex(
            (h) => h[0]?.categoryName === 'Right'
          );

          if (leftIdx !== -1) {
            bySlot[0] = {
              landmarks: result.landmarks[leftIdx],
              handedness: 'Left',
            };
          }
          if (rightIdx !== -1) {
            bySlot[1] = {
              landmarks: result.landmarks[rightIdx],
              handedness: 'Right',
            };
          }

          // Fallback: if handedness classification missing, just fill slots
          // in detection order.
          if (leftIdx === -1 && rightIdx === -1) {
            result.landmarks.forEach((lm, i) => {
              if (i < MAX_HANDS) {
                bySlot[i] = {
                  landmarks: lm,
                  handedness:
                    (result!.handedness[i]?.[0]?.categoryName as Handedness) ??
                    'Right',
                };
              }
            });
          }

          trackers.forEach((tracker, i) => {
            tracker.update(bySlot[i] ?? null, dt);
          });
        } else {
          trackers.forEach((tracker) => tracker.update(null, dt));
        }

        const nextHands = trackers.map((t) => t.state);
        engine.updateHands(nextHands);
        setHands(nextHands.map((h) => ({ ...h, center: { ...h.center } })));
      };

      engine.start(onFrame);
      setStatus('running');
    }

    setup();

    return () => {
      cancelled = true;
      engineRef.current?.dispose();
      engineRef.current = null;
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return { videoRef, canvasRef, status, errorMessage, hands, fps };
}
