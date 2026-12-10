import { useState } from "react";
import { recomputeDraw, sha256Hex, type RecomputedDraw } from "../lib/fairness";
import type { Raffle } from "../lib/types";

interface VerifyPanelProps {
  raffle: Raffle;
}

type Verdict =
  | { state: "idle" }
  | { state: "checking" }
  | { state: "done"; commitmentOk: boolean; drawOk: boolean; recomputed: RecomputedDraw };

/** Lets anyone recompute the draw in their own browser with Web Crypto. */
export function VerifyPanel({ raffle }: VerifyPanelProps) {
  const [verdict, setVerdict] = useState<Verdict>({ state: "idle" });

  async function verify() {
    if (!raffle.seed || !raffle.drawn_pool) return;
    setVerdict({ state: "checking" });

    const commitmentOk = (await sha256Hex(raffle.seed)) === raffle.seed_hash;
    const recomputed = await recomputeDraw(raffle.seed, raffle.drawn_pool);
    const drawOk =
      recomputed.winner === raffle.winner_number &&
      recomputed.eliminated.length === raffle.eliminated.length &&
      recomputed.eliminated.every((n, i) => n === raffle.eliminated[i]);

    setVerdict({ state: "done", commitmentOk, drawOk, recomputed });
  }

  return (
    <section className="panel verify">
      <h2>🔍 Sorteo verificable</h2>
      <p className="hint">
        Al crear la rifa se publicó el hash de una semilla secreta. Al sortear, la semilla se
        revela y el resultado se calcula como SHA-256(semilla : números pagados : giro). Tu
        navegador puede repetir ese cálculo ahora mismo.
      </p>

      <dl className="facts">
        <dt>Compromiso publicado (SHA-256 de la semilla)</dt>
        <dd>
          <code>{raffle.seed_hash}</code>
        </dd>
        <dt>Semilla revelada</dt>
        <dd>
          <code>{raffle.seed}</code>
        </dd>
        <dt>Números pagados al momento del sorteo</dt>
        <dd>
          <code>{(raffle.drawn_pool ?? []).join(", ")}</code>
        </dd>
      </dl>

      <button
        type="button"
        className="btn primary"
        onClick={verify}
        disabled={verdict.state === "checking"}
      >
        {verdict.state === "checking" ? "Verificando…" : "Verificar en mi navegador"}
      </button>

      {verdict.state === "done" && (
        <div className={`verdict ${verdict.commitmentOk && verdict.drawOk ? "ok" : "bad"}`}>
          <p>
            {verdict.commitmentOk
              ? "✅ La semilla coincide con el hash publicado."
              : "❌ La semilla no coincide con el hash publicado."}
          </p>
          <p>
            {verdict.drawOk
              ? "✅ El resultado recalculado coincide con el sorteo."
              : "❌ El resultado recalculado no coincide con el sorteo."}
          </p>
          <p className="hint">
            Recalculado aquí: al agua #{verdict.recomputed.eliminated.join(" y #")}, ganador #
            {verdict.recomputed.winner}.
          </p>
        </div>
      )}
    </section>
  );
}
