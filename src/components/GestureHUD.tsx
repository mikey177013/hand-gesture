import { EFFECT_NAMES, EffectType, type HandVFXState } from '../vision/types';
import './GestureHUD.css';

interface Props {
  hands: HandVFXState[];
  fps: number;
}

const EFFECT_COLOR: Record<EffectType, string> = {
  [EffectType.NONE]: '#8b91a8',
  [EffectType.RED_PULSE]: '#ff2d55',
  [EffectType.GLITCH]: '#b0ff2d',
  [EffectType.CHROMA]: '#ff5df0',
  [EffectType.HOLOGRAM]: '#2de3ff',
};

const LEGEND: { finger: string; effect: EffectType }[] = [
  { finger: 'Thumb + Index', effect: EffectType.RED_PULSE },
  { finger: 'Thumb + Middle', effect: EffectType.GLITCH },
  { finger: 'Thumb + Ring', effect: EffectType.CHROMA },
  { finger: 'Thumb + Pinky', effect: EffectType.HOLOGRAM },
];

function HandCard({ hand, label }: { hand: HandVFXState; label: string }) {
  const color = EFFECT_COLOR[hand.effect];
  return (
    <div className={`hand-card ${hand.present ? 'present' : 'absent'}`}>
      <div className="hand-card-header">
        <span className="hand-label">{label}</span>
        <span
          className="hand-effect-pill"
          style={{
            color,
            borderColor: hand.present ? color : 'rgba(255,255,255,0.15)',
            opacity: hand.present ? 1 : 0.4,
          }}
        >
          {hand.present ? EFFECT_NAMES[hand.effect] : 'NOT DETECTED'}
        </span>
      </div>
      {hand.present && (
        <div className="hand-meters">
          <Meter label="Intensity" value={hand.intensity} color={color} />
          <Meter label="Scale" value={Math.min(hand.scale / 1.6, 1)} color={color} />
          <Meter
            label="Facing"
            value={(hand.facing + 1) / 2}
            color={color}
            sublabel={
              hand.facing > 0.35 ? 'Palm' : hand.facing < -0.35 ? 'Back' : 'Edge'
            }
          />
        </div>
      )}
    </div>
  );
}

function Meter({
  label,
  value,
  color,
  sublabel,
}: {
  label: string;
  value: number;
  color: string;
  sublabel?: string;
}) {
  const pct = Math.max(0, Math.min(1, value)) * 100;
  return (
    <div className="meter">
      <div className="meter-label">
        <span>{label}</span>
        {sublabel && <span className="meter-sublabel">{sublabel}</span>}
      </div>
      <div className="meter-track">
        <div
          className="meter-fill"
          style={{ width: `${pct}%`, background: color }}
        />
      </div>
    </div>
  );
}

export function GestureHUD({ hands, fps }: Props) {
  return (
    <>
      <div className="hud-top">
        <div className="brand">
          <span className="brand-dot" />
          GestureFX
        </div>
        <div className="fps-badge">{fps > 0 ? `${fps.toFixed(0)} FPS` : '—'}</div>
      </div>

      <div className="hud-hands">
        <HandCard hand={hands[0]} label="Hand A" />
        <HandCard hand={hands[1]} label="Hand B" />
      </div>

      <div className="hud-legend">
        <div className="legend-title">Gesture Guide</div>
        {LEGEND.map((item) => (
          <div className="legend-row" key={item.effect}>
            <span
              className="legend-swatch"
              style={{ background: EFFECT_COLOR[item.effect] }}
            />
            <span className="legend-finger">{item.finger}</span>
            <span className="legend-arrow">→</span>
            <span className="legend-name">{EFFECT_NAMES[item.effect]}</span>
          </div>
        ))}
        <div className="legend-hint">
          Pinch tighter for more intensity · move closer to scale up · rotate
          your hand to steer the effect
        </div>
      </div>
    </>
  );
}
