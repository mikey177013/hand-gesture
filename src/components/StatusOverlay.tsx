import type { EngineStatus } from '../hooks/useHandVFX';
import './StatusOverlay.css';

interface Props {
  status: EngineStatus;
  errorMessage: string | null;
  onRetry: () => void;
}

const COPY: Partial<Record<EngineStatus, { title: string; body: string }>> = {
  idle: { title: 'Initializing', body: 'Starting up the engine…' },
  'requesting-camera': {
    title: 'Waiting for camera access',
    body: 'Allow camera permission in your browser to begin tracking your hands.',
  },
  'loading-model': {
    title: 'Loading hand-tracking model',
    body: 'Downloading the MediaPipe hand landmark model and spinning up the GPU pipeline…',
  },
};

export function StatusOverlay({ status, errorMessage, onRetry }: Props) {
  if (status === 'running') return null;

  const isError = status === 'camera-error' || status === 'model-error';
  const copy = COPY[status];

  return (
    <div className="status-overlay">
      <div className="status-card">
        {!isError && <div className="spinner" aria-hidden="true" />}
        {isError ? (
          <>
            <div className="status-icon error">!</div>
            <h2>Something went wrong</h2>
            <p>{errorMessage ?? 'Unable to start the experience.'}</p>
            <button className="retry-btn" onClick={onRetry}>
              Try again
            </button>
          </>
        ) : (
          <>
            <h2>{copy?.title}</h2>
            <p>{copy?.body}</p>
          </>
        )}
      </div>
    </div>
  );
}
