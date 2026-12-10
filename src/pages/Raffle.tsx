import { useEffect, useMemo, useRef, useState } from "react";
import type { RealtimePostgresChangesPayload } from "@supabase/supabase-js";
import { supabase, translateError } from "../lib/supabase";
import { adminKeyFor, loadAlias, saveAlias } from "../lib/storage";
import type { DrawResult, Raffle, Ticket } from "../lib/types";
import { Board } from "../components/Board";
import { DrawReveal } from "../components/DrawReveal";
import { VerifyPanel } from "../components/VerifyPanel";

interface RafflePageProps {
  raffleId: string;
}

export function RafflePage({ raffleId }: RafflePageProps) {
  const [raffle, setRaffle] = useState<Raffle | null>(null);
  const [tickets, setTickets] = useState<Map<number, Ticket>>(new Map());
  const [viewers, setViewers] = useState(0);
  const [alias, setAlias] = useState(loadAlias);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [adminSelected, setAdminSelected] = useState<number | null>(null);
  const [highlighted, setHighlighted] = useState<number | null>(null);
  const [animateReveal, setAnimateReveal] = useState(false);
  const [drawing, setDrawing] = useState(false);
  const [reserving, setReserving] = useState(false);
  const [copied, setCopied] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);

  const raffleRef = useRef<Raffle | null>(null);
  const aliasInputRef = useRef<HTMLInputElement>(null);

  const adminKey = adminKeyFor(raffleId);
  const isAdmin = adminKey !== null;

  useEffect(() => {
    raffleRef.current = raffle;
  }, [raffle]);

  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(null), 6000);
    return () => window.clearTimeout(t);
  }, [notice]);

  // Initial load
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [raffleRes, ticketsRes] = await Promise.all([
        supabase.from("raffles").select("*").eq("id", raffleId).maybeSingle(),
        supabase.from("tickets").select("*").eq("raffle_id", raffleId),
      ]);
      if (cancelled) return;
      const loadError = raffleRes.error ?? ticketsRes.error;
      if (loadError) {
        setError(translateError(loadError.message));
        return;
      }
      if (!raffleRes.data) {
        setNotFound(true);
        return;
      }
      setRaffle(raffleRes.data as Raffle);
      setTickets(new Map((ticketsRes.data as Ticket[]).map((t) => [t.number, t])));
    })();
    return () => {
      cancelled = true;
    };
  }, [raffleId]);

  // Realtime: ticket changes, the draw, and who is watching
  useEffect(() => {
    const channel = supabase.channel(`raffle:${raffleId}`, {
      config: { presence: { key: crypto.randomUUID() } },
    });

    channel
      .on<Ticket>(
        "postgres_changes",
        { event: "*", schema: "public", table: "tickets", filter: `raffle_id=eq.${raffleId}` },
        (payload: RealtimePostgresChangesPayload<Ticket>) => {
          setTickets((prev) => {
            const next = new Map(prev);
            if (payload.eventType === "DELETE") {
              const old = payload.old as Partial<Ticket>;
              if (old.number !== undefined) next.delete(old.number);
            } else {
              const row = payload.new as Ticket;
              next.set(row.number, row);
            }
            return next;
          });
        },
      )
      .on<Raffle>(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "raffles", filter: `id=eq.${raffleId}` },
        (payload: RealtimePostgresChangesPayload<Raffle>) => {
          const next = payload.new as Raffle;
          const prev = raffleRef.current;
          if (prev && prev.drawn_at === null && next.drawn_at !== null) setAnimateReveal(true);
          setRaffle(next);
        },
      )
      .on("presence", { event: "sync" }, () => {
        setViewers(Object.keys(channel.presenceState()).length);
      })
      .subscribe((status) => {
        if (status === "SUBSCRIBED") void channel.track({ joined_at: Date.now() });
      });

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [raffleId]);

  // Numbers picked on this device that are still free (someone else may have taken one).
  const validPicked = useMemo(
    () => Array.from(picked).filter((n) => !tickets.has(n)).sort((a, b) => a - b),
    [picked, tickets],
  );

  function handlePick(n: number) {
    setError(null);
    if (!raffle || raffle.drawn_at) return;

    const ticket = tickets.get(n);
    if (ticket) {
      if (isAdmin) setAdminSelected((current) => (current === n ? null : n));
      else setError("Ese número ya fue tomado.");
      return;
    }

    setAdminSelected(null);
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(n)) next.delete(n);
      else next.add(n);
      return next;
    });
  }

  async function confirmReserve() {
    if (!raffle || validPicked.length === 0) return;
    const name = alias.trim();
    if (name.length === 0) {
      setError("Escribe tu nombre antes de apartar.");
      aliasInputRef.current?.focus();
      return;
    }
    saveAlias(name);
    setReserving(true);
    setError(null);

    const done: number[] = [];
    const failed: string[] = [];
    for (const n of validPicked) {
      const { error: rpcError } = await supabase.rpc("reserve_ticket", {
        p_raffle: raffle.id,
        p_number: n,
        p_alias: name,
      });
      if (rpcError) failed.push(`#${n}: ${translateError(rpcError.message)}`);
      else done.push(n);
    }

    setReserving(false);
    setPicked(new Set());
    if (done.length > 0) {
      setNotice(
        `Apartaste ${done.map((n) => `#${n}`).join(", ")}. El organizador confirmará tu pago.`,
      );
    }
    if (failed.length > 0) setError(failed.join(" · "));
  }

  async function handleAdminAction(status: "paid" | "reserved" | "free") {
    if (!raffle || adminSelected === null || !adminKey) return;
    setError(null);
    const { error: rpcError } = await supabase.rpc("set_ticket_status", {
      p_raffle: raffle.id,
      p_admin_key: adminKey,
      p_number: adminSelected,
      p_status: status,
    });
    if (rpcError) {
      setError(translateError(rpcError.message));
      return;
    }
    setAdminSelected(null);
  }

  async function handleDraw() {
    if (!raffle || !adminKey) return;
    setError(null);
    setDrawing(true);
    const { data, error: rpcError } = await supabase.rpc("draw_raffle", {
      p_raffle: raffle.id,
      p_admin_key: adminKey,
    });
    setDrawing(false);
    if (rpcError) {
      setError(translateError(rpcError.message));
      return;
    }
    const result = data as DrawResult;
    // The realtime UPDATE will arrive too; applying the RPC result first keeps the admin in sync.
    if (raffleRef.current && raffleRef.current.drawn_at === null) setAnimateReveal(true);
    setRaffle((prev) =>
      prev
        ? {
            ...prev,
            seed: result.seed,
            drawn_pool: result.drawn_pool,
            eliminated: result.eliminated,
            winner_number: result.winner_number,
            winner_alias: result.winner_alias,
            drawn_at: new Date().toISOString(),
          }
        : prev,
    );
  }

  async function copyLink() {
    await navigator.clipboard.writeText(window.location.href);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  }

  if (notFound) {
    return (
      <main className="shell">
        <div className="panel alert">Esta rifa no existe.</div>
        <a className="link" href="#/">
          Volver al inicio
        </a>
      </main>
    );
  }

  if (!raffle) {
    return (
      <main className="shell">
        {error ? <div className="panel alert">{error}</div> : <p className="hint">Cargando…</p>}
      </main>
    );
  }

  const total = raffle.total_numbers;
  const takenCount = tickets.size;
  const paidCount = Array.from(tickets.values()).filter((t) => t.status === "paid").length;
  const reservedCount = takenCount - paidCount;
  const freeCount = total - takenCount;
  const price = Number(raffle.price);
  const isDrawn = raffle.drawn_at !== null;
  const adminTicket = adminSelected !== null ? tickets.get(adminSelected) : undefined;
  const shareText = encodeURIComponent(
    `🎟️ ${raffle.name} — premio: ${raffle.prize}. Elige tu número aquí: ${window.location.href}`,
  );

  return (
    <main className={`shell ${validPicked.length > 0 && !isDrawn ? "has-cta" : ""}`}>
      <header className="topbar">
        <a className="brand" href="#/">
          <span className="brand-mark" aria-hidden="true">
            🎟️
          </span>
          Rifa Viva
        </a>
        <span className="live" title="Personas conectadas ahora">
          <span className="live-dot" aria-hidden="true" />
          En vivo · {viewers} {viewers === 1 ? "persona" : "personas"}
        </span>
      </header>

      <section className="poster">
        <div className="poster-media">
          {raffle.image_url ? (
            <img src={raffle.image_url} alt={`Premio: ${raffle.prize}`} loading="eager" />
          ) : (
            <div className="poster-placeholder" aria-hidden="true">
              🎁
            </div>
          )}
        </div>
        <div className="poster-body">
          <h1>{raffle.name}</h1>
          <div className="prize-box">
            <span className="prize-label">Premio</span>
            <p className="prize-name">{raffle.prize}</p>
          </div>
          <div className="poster-meta">
            <span className="pill price">
              Valor del boleto <strong>${price.toFixed(2)}</strong>
            </span>
            {isAdmin && <span className="pill admin">Organizador</span>}
          </div>
          <div className="poster-actions">
            <button type="button" className="btn ghost" onClick={copyLink}>
              {copied ? "Link copiado ✓" : "Copiar link"}
            </button>
            <a
              className="btn whatsapp"
              href={`https://wa.me/?text=${shareText}`}
              target="_blank"
              rel="noreferrer"
            >
              Compartir por WhatsApp
            </a>
          </div>
        </div>
      </section>

      <section className="panel progress" aria-label="Avance de la rifa">
        <div className="progress-row">
          <span>
            <strong>{takenCount}</strong> de {total} números tomados
          </span>
          <span>
            <strong>{paidCount}</strong> pagados
          </span>
        </div>
        <div className="bar" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={takenCount}>
          <div className="bar-taken" style={{ width: `${(takenCount / total) * 100}%` }} />
          <div className="bar-paid" style={{ width: `${(paidCount / total) * 100}%` }} />
        </div>
      </section>

      {isDrawn && (
        <DrawReveal
          raffle={raffle}
          animate={animateReveal}
          onHighlight={setHighlighted}
          onFinished={() => setAnimateReveal(false)}
        />
      )}

      {!isDrawn && (
        <section className="panel howto">
          <ol className="steps">
            <li>
              <span className="step-n">1</span>
              <span>
                <strong>Toca los números</strong> que quieras jugar.
              </span>
            </li>
            <li>
              <span className="step-n">2</span>
              <span>
                Se marcan en <strong>verde</strong> al elegirlos.
              </span>
            </li>
            <li>
              <span className="step-n">3</span>
              <span>
                Toca <strong>Apartar ahora</strong> abajo.
              </span>
            </li>
          </ol>
          <label className="alias">
            Tu nombre o apodo
            <input
              ref={aliasInputRef}
              maxLength={30}
              value={alias}
              onChange={(e) => setAlias(e.target.value)}
              placeholder="Ana R."
              autoComplete="nickname"
            />
          </label>
        </section>
      )}

      {isAdmin && !isDrawn && adminTicket && (
        <section className="panel admin-actions" aria-live="polite">
          <p>
            Número <strong>#{adminTicket.number}</strong> · {adminTicket.holder_alias} ·{" "}
            {adminTicket.status === "paid" ? "pagado" : "apartado"}
          </p>
          <div className="row">
            {adminTicket.status === "reserved" ? (
              <button type="button" className="btn primary" onClick={() => handleAdminAction("paid")}>
                Marcar pagado
              </button>
            ) : (
              <button type="button" className="btn" onClick={() => handleAdminAction("reserved")}>
                Volver a apartado
              </button>
            )}
            <button type="button" className="btn danger" onClick={() => handleAdminAction("free")}>
              Liberar
            </button>
            <button type="button" className="btn ghost" onClick={() => setAdminSelected(null)}>
              Cancelar
            </button>
          </div>
        </section>
      )}

      {notice && (
        <p className="toast ok" role="status">
          {notice}
        </p>
      )}
      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}

      <div className="legend" aria-label="Leyenda">
        <span className="legend-item">
          <span className="swatch free" aria-hidden="true">
            1
          </span>
          Libre ({freeCount})
        </span>
        <span className="legend-item picked">
          <span className="swatch picked" aria-hidden="true">
            ✓
          </span>
          Tu elección ({validPicked.length})
        </span>
        <span className="legend-item reserved">
          <span className="swatch reserved" aria-hidden="true">
            1
          </span>
          Apartado ({reservedCount})
        </span>
        <span className="legend-item paid">
          <span className="swatch paid" aria-hidden="true">
            1
          </span>
          Pagado ({paidCount})
        </span>
      </div>

      <section className="sheet">
        <Board
          total={total}
          tickets={tickets}
          picked={picked}
          adminSelected={adminSelected}
          highlighted={highlighted}
          myAlias={alias.trim()}
          eliminated={isDrawn && !animateReveal ? raffle.eliminated : []}
          winner={isDrawn && !animateReveal ? raffle.winner_number : null}
          disabled={isDrawn || reserving}
          onPick={handlePick}
        />
      </section>

      {isAdmin && !isDrawn && (
        <section className="panel draw-panel">
          <h2>🎰 Sorteo en vivo</h2>
          <p className="hint">
            Dos números salen "al agua" y el tercero gana. Solo participan los números pagados. Se
            necesitan al menos 3.
          </p>
          <button
            type="button"
            className="btn primary big"
            disabled={paidCount < 3 || drawing}
            onClick={handleDraw}
          >
            {drawing ? "Sorteando…" : `Sortear entre ${paidCount} pagados`}
          </button>
        </section>
      )}

      {isDrawn && <VerifyPanel raffle={raffle} />}

      <footer className="footer">
        <a className="link" href="#/">
          Crear otra rifa
        </a>
        <span className="made-with">Hecho con Supabase · Postgres · RLS · Realtime</span>
      </footer>

      {validPicked.length > 0 && !isDrawn && (
        <div className="cta-wrap">
          <div className="cta">
            <div className="cta-info">
              <span className="cta-label">
                {validPicked.length} {validPicked.length === 1 ? "número" : "números"} ·{" "}
                ${(validPicked.length * price).toFixed(2)}
              </span>
              <span className="cta-numbers">{validPicked.map((n) => `#${n}`).join("  ")}</span>
            </div>
            <div className="cta-actions">
              <button
                type="button"
                className="btn ghost small"
                onClick={() => setPicked(new Set())}
                disabled={reserving}
              >
                Limpiar
              </button>
              <button type="button" className="btn cta-go" onClick={confirmReserve} disabled={reserving}>
                {reserving ? "Apartando…" : "Apartar ahora"}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
