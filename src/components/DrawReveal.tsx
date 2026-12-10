import { useEffect, useState } from "react";
import type { Raffle } from "../lib/types";

interface DrawRevealProps {
  raffle: Raffle;
  /** True only on the device(s) that watched the draw happen live. */
  animate: boolean;
  onHighlight: (n: number | null) => void;
  /** Called once the winner is on screen, so the board can mark the result. */
  onFinished: () => void;
}

const SPIN_MS = 2500;
const STEP_MS = 1500;

/**
 * Three-spin choreography: spin, "al agua" #1, "al agua" #2, winner.
 * Every connected device plays it when the raffles row flips to drawn.
 */
export function DrawReveal({ raffle, animate, onHighlight, onFinished }: DrawRevealProps) {
  const [step, setStep] = useState(() => (animate ? 0 : 3));

  useEffect(() => {
    if (!animate) return;
    const pool = raffle.drawn_pool ?? [];
    const spin = window.setInterval(() => {
      onHighlight(pool[Math.floor(Math.random() * pool.length)] ?? null);
    }, 80);
    const t1 = window.setTimeout(() => {
      window.clearInterval(spin);
      onHighlight(null);
      setStep(1);
    }, SPIN_MS);
    const t2 = window.setTimeout(() => setStep(2), SPIN_MS + STEP_MS);
    const t3 = window.setTimeout(() => {
      setStep(3);
      onFinished();
    }, SPIN_MS + STEP_MS * 2);
    return () => {
      window.clearInterval(spin);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
    };
    // Runs once per draw; the choreography must not restart on re-renders.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [animate]);

  const [first, second] = raffle.eliminated;

  if (step === 0) {
    return (
      <section className="panel reveal spinning" aria-live="polite">
        <p className="reveal-title">🎰 Girando…</p>
      </section>
    );
  }

  return (
    <section className="panel reveal" aria-live="polite">
      {step >= 1 && (
        <p className="reveal-line splash">
          🌊 ¡Al agua! <strong>#{first}</strong>
        </p>
      )}
      {step >= 2 && (
        <p className="reveal-line splash">
          🌊 ¡Al agua! <strong>#{second}</strong>
        </p>
      )}
      {step >= 3 && (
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
  const pieces = Array.from({ length: 24 }, (_, i) => i);
  return (
    <div className="confetti" aria-hidden="true">
      {pieces.map((i) => (
        <span
          key={i}
          style={{
            left: `${(i * 37) % 100}%`,
            animationDelay: `${(i % 6) * 0.15}s`,
            background: ["#f59e0b", "#10b981", "#3b82f6", "#ec4899"][i % 4],
          }}
        />
      ))}
    </div>
  );
}
