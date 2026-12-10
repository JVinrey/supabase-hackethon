import { useEffect, useState } from "react";
import type { Raffle } from "../lib/types";
import { RouletteWheel } from "./RouletteWheel";

interface DrawRevealProps {
  raffle: Raffle;
  /** True only on the device(s) that watched the draw happen live. */
  animate: boolean;
  /** Called once the winner is on screen, so the board can mark the result. */
  onFinished: () => void;
}

/**
 * Stages of the three-spin choreography.
 * 0 spin → 1 "al agua" #1 → 2 spin → 3 "al agua" #2 → 4 spin → 5 winner.
 * Every connected device plays it when the raffles row flips to drawn.
 */
const PAUSE_MS = 1700;
const SPIN_MS = 4200;
const FINAL_SPIN_MS = 5600;

export function DrawReveal({ raffle, animate, onFinished }: DrawRevealProps) {
  const picks = [...raffle.eliminated, raffle.winner_number ?? 0];
  const pool = raffle.drawn_pool && raffle.drawn_pool.length > 0 ? raffle.drawn_pool : picks;

  const [stage, setStage] = useState(() => (animate ? 0 : 5));
  const [spin, setSpin] = useState<{ id: number; target: number | null }>(() =>
    animate ? { id: 1, target: picks[0] } : { id: 0, target: null },
  );

  // After each "al agua" pause, launch the next spin.
  useEffect(() => {
    if (stage !== 1 && stage !== 3) return;
    const nextIdx = stage === 1 ? 1 : 2;
    const t = window.setTimeout(() => {
      setSpin({ id: nextIdx + 1, target: picks[nextIdx] });
      setStage(stage + 1);
    }, PAUSE_MS);
    return () => window.clearTimeout(t);
    // picks are fixed once the raffle is drawn.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage]);

  function handleSettled() {
    if (stage === 0) setStage(1);
    else if (stage === 2) setStage(3);
    else if (stage === 4) {
      setStage(5);
      onFinished();
    }
  }

  const [first, second] = raffle.eliminated;
  const shownEliminated = stage >= 5 ? raffle.eliminated : stage >= 3 ? [first, second] : stage >= 1 ? [first] : [];
  const spinningTo = stage === 0 ? "al primer giro" : stage === 2 ? "al segundo giro" : stage === 4 ? "al giro final" : null;

  return (
    <section className="panel reveal" aria-live="polite">
      <p className="reveal-title">
        {stage === 5 ? "🏆 Resultado del sorteo" : `🎰 Girando… ${spinningTo ?? ""}`}
      </p>

      <RouletteWheel
        pool={pool}
        target={spin.target}
        spinId={spin.id}
        restingOn={animate ? null : raffle.winner_number}
        eliminated={shownEliminated}
        winner={stage >= 5 ? raffle.winner_number : null}
        durationMs={stage === 4 ? FINAL_SPIN_MS : SPIN_MS}
        onSettled={handleSettled}
      />

      <div className="reveal-lines">
        {stage >= 1 && (
          <p className="reveal-line splash">
            🌊 ¡Al agua! <strong>#{first}</strong>
          </p>
        )}
        {stage >= 3 && (
          <p className="reveal-line splash">
            🌊 ¡Al agua! <strong>#{second}</strong>
          </p>
        )}
      </div>

      {stage >= 5 && (
        <div className="winner-box">
          <Confetti />
          <p className="reveal-title">🏆 ¡Ganador!</p>
          <p className="winner-number">#{raffle.winner_number}</p>
          <p className="winner-alias">{raffle.winner_alias ?? "Sin nombre"}</p>
          <p className="winner-prize">Premio: {raffle.prize}</p>
        </div>
      )}
    </section>
  );
}

function Confetti() {
  const pieces = Array.from({ length: 28 }, (_, i) => i);
  return (
    <div className="confetti" aria-hidden="true">
      {pieces.map((i) => (
        <span
          key={i}
          style={{
            left: `${(i * 37) % 100}%`,
            animationDelay: `${(i % 7) * 0.15}s`,
            background: ["#f59e0b", "#10b981", "#3b82f6", "#ec4899", "#facc15"][i % 5],
          }}
        />
      ))}
    </div>
  );
}
