import { useEffect, useRef, useState } from "react";

interface RouletteWheelProps {
  /** Segments, in order. Must contain every target. */
  pool: number[];
  /** Number to land on for the current spin; null when idle. */
  target: number | null;
  /** Bump this to start a new spin, even towards the same target. */
  spinId: number;
  /** Where the wheel rests before the first spin (e.g. the winner on a page loaded after the draw). */
  restingOn: number | null;
  eliminated: number[];
  winner: number | null;
  durationMs: number;
  onSettled: (n: number) => void;
}

const FULL_TURNS = 5;

function polar(radius: number, degreesFromTop: number): [number, number] {
  const rad = (degreesFromTop * Math.PI) / 180;
  return [radius * Math.sin(rad), -radius * Math.cos(rad)];
}

/** Rotation (deg, clockwise) that puts the center of segment `idx` under the top pointer. */
function restAngle(idx: number, segment: number): number {
  return 360 - (idx * segment + segment / 2);
}

/**
 * SVG roulette. Segments start at 12 o'clock and go clockwise; a CSS transform
 * spins the wheel so the target segment ends under the fixed pointer.
 */
export function RouletteWheel({
  pool,
  target,
  spinId,
  restingOn,
  eliminated,
  winner,
  durationMs,
  onSettled,
}: RouletteWheelProps) {
  const segment = 360 / pool.length;
  const [rotation, setRotation] = useState(() => {
    const idx = restingOn === null ? -1 : pool.indexOf(restingOn);
    return idx >= 0 ? restAngle(idx, segment) : 0;
  });
  const [spinning, setSpinning] = useState(false);
  const rotationRef = useRef(rotation);

  useEffect(() => {
    if (spinId === 0 || target === null) return;
    const idx = pool.indexOf(target);
    if (idx < 0) return;
    const current = rotationRef.current;
    const completedTurns = Math.floor(current / 360) * 360;
    let next = completedTurns + FULL_TURNS * 360 + restAngle(idx, segment);
    while (next <= current + 360) next += 360;
    rotationRef.current = next;
    setSpinning(true);
    setRotation(next);
    // One spin per spinId; pool/target are fixed for that spin.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spinId]);

  const labelSize = pool.length > 60 ? 4.5 : pool.length > 30 ? 6.5 : pool.length > 14 ? 9 : 12;
  const showLabels = pool.length <= 100;

  return (
    <div className="wheel-wrap" aria-label="Ruleta del sorteo" role="img">
      <div className="wheel-pointer" aria-hidden="true" />
      <div
        className="wheel"
        style={{
          transform: `rotate(${rotation}deg)`,
          transition: spinning
            ? `transform ${durationMs}ms cubic-bezier(0.12, 0.72, 0.08, 1)`
            : "none",
        }}
        onTransitionEnd={(event) => {
          if (event.propertyName !== "transform") return;
          setSpinning(false);
          if (target !== null) onSettled(target);
        }}
      >
        <svg viewBox="-100 -100 200 200">
          {pool.map((n, i) => {
            const a0 = i * segment;
            const a1 = (i + 1) * segment;
            const [x0, y0] = polar(96, a0);
            const [x1, y1] = polar(96, a1);
            const [lx, ly] = polar(74, a0 + segment / 2);
            const isWinner = winner === n;
            const isOut = eliminated.includes(n);
            const fill = isWinner ? "#facc15" : isOut ? "#7f1d1d" : i % 2 === 0 ? "#065f46" : "#1e293b";
            return (
              <g key={n}>
                <path
                  d={`M 0 0 L ${x0} ${y0} A 96 96 0 ${segment > 180 ? 1 : 0} 1 ${x1} ${y1} Z`}
                  fill={fill}
                  stroke="#020617"
                  strokeWidth="0.8"
                />
                {showLabels && (
                  <text
                    x={lx}
                    y={ly}
                    fontSize={labelSize}
                    fontWeight={800}
                    fill={isWinner ? "#111827" : isOut ? "#fca5a5" : "#f1f5f9"}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    transform={`rotate(${a0 + segment / 2} ${lx} ${ly})`}
                  >
                    {n}
                  </text>
                )}
              </g>
            );
          })}
          <circle r="96" fill="none" stroke="#facc15" strokeWidth="2.5" />
          <circle r="14" fill="#0f172a" stroke="#facc15" strokeWidth="2" />
          <text x="0" y="0" fontSize="9" textAnchor="middle" dominantBaseline="middle">
            🎟️
          </text>
        </svg>
      </div>
    </div>
  );
}
