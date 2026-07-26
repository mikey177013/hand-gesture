import { useHandVFX } from './hooks/useHandVFX';
import { GestureHUD } from './components/GestureHUD';
import { StatusOverlay } from './components/StatusOverlay';
import './App.css';

function App() {
  const { videoRef, canvasRef, status, errorMessage, hands, fps } = useHandVFX();

  return (
    <div className="app-stage">
      <video ref={videoRef} className="source-video" playsInline muted autoPlay />
      <canvas ref={canvasRef} className="vfx-canvas" />

      {status === 'running' && <GestureHUD hands={hands} fps={fps} />}

      <StatusOverlay
        status={status}
        errorMessage={errorMessage}
        onRetry={() => window.location.reload()}
      />
    </div>
  );
}

export default App;
