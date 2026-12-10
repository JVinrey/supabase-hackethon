import { useEffect, useRef, useState } from "react";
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
  const [selected, setSelected] = useState<number | null>(null);
  const [highlighted, setHighlighted] = useState<number | null>(null);
  const [animateReveal, setAnimateReveal] = useState(false);
  const [drawing, setDrawing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);

  const raffleRef = useRef<Raffle | null>(null);
  const aliasInputRef = useRef<HTMLInputElement>(null);

  const adminKey = adminKeyFor(raffleId);
  const isAdmin = adminKey !== null;

  useEffect(() => {
    raffleRef.current = raffle;
  }, [raffle]);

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

  async function handlePick(n: number) {
    setError(null);
    if (!raffle || raffle.drawn_at) return;

    const ticket = tickets.get(n);
    if (ticket && isAdmin) {
      setSelected((current) => (current === n ? null : n));
      return;
    }
    if (ticket) {
      setError("Ese número ya fue tomado.");
      return;
    }

    const name = alias.trim();
    if (name.length === 0) {
      setError("Escribe tu nombre antes de elegir un número.");
      aliasInputRef.current?.focus();
      return;
    }
    saveAlias(name);

    const { error: rpcError } = await supabase.rpc("reserve_ticket", {
      p_raffle: raffle.id,
      p_number: n,
      p_alias: name,
    });
    if (rpcError) setError(translateError(rpcError.message));
  }

  async function handleAdminAction(status: "paid" | "reserved" | "free") {
    if (!raffle || selected === null || !adminKey) return;
    setError(null);
    const { error: rpcError } = await supabase.rpc("set_ticket_status", {
      p_raffle: raffle.id,
      p_admin_key: adminKey,
      p_number: selected,
      p_status: status,
    });
    if (rpcError) {
      setError(translateError(rpcError.message));
      return;
    }
    setSelected(null);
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
        <div className="card alert">Esta rifa no existe.</div>
        <a className="link" href="#/">
          Volver al inicio
        </a>
      </main>
    );
  }

  if (!raffle) {
    return (
      <main className="shell">
        {error ? <div className="card alert">{error}</div> : <p className="hint">Cargando…</p>}
      </main>
    );
  }

  const paidCount = Array.from(tickets.values()).filter((t) => t.status === "paid").length;
  const isDrawn = raffle.drawn_at !== null;
  const selectedTicket = selected !== null ? tickets.get(selected) : undefined;

  return (
    <main className="shell">
      <header className="card raffle-header">
        <div>
          <h1>{raffle.name}</h1>
          <p className="prize">🎁 {raffle.prize}</p>
          <p className="meta">
            ${Number(raffle.price).toFixed(2)} por número · {tickets.size}/{raffle.total_numbers}{" "}
            tomados · {paidCount} pagados
          </p>
        </div>
        <div className="header-actions">
          <span className="pill" title="Personas conectadas ahora">
            👀 {viewers} viendo ahora
          </span>
          {isAdmin && <span className="pill admin">Organizador</span>}
          <button type="button" className="ghost" onClick={copyLink}>
            {copied ? "Copiado ✓" : "Copiar link"}
          </button>
        </div>
      </header>

      {isDrawn && (
        <DrawReveal
          raffle={raffle}
          animate={animateReveal}
          onHighlight={setHighlighted}
          onFinished={() => setAnimateReveal(false)}
        />
      )}

      {!isDrawn && (
        <section className="card controls">
          <label className="alias">
            Tu nombre o apodo
            <input
              ref={aliasInputRef}
              maxLength={30}
              value={alias}
              onChange={(e) => setAlias(e.target.value)}
              placeholder="Ana R."
            />
          </label>
          <p className="hint">Toca un número libre para reservarlo. Todos lo verán al instante.</p>
        </section>
      )}

      {isAdmin && !isDrawn && selectedTicket && (
        <section className="card admin-actions">
          <p>
            Número <strong>#{selectedTicket.number}</strong> · {selectedTicket.holder_alias} ·{" "}
            {selectedTicket.status === "paid" ? "pagado" : "reservado"}
          </p>
          <div className="row">
            {selectedTicket.status === "reserved" ? (
              <button type="button" className="primary" onClick={() => handleAdminAction("paid")}>
                Marcar pagado
              </button>
            ) : (
              <button type="button" onClick={() => handleAdminAction("reserved")}>
                Volver a reservado
              </button>
            )}
            <button type="button" className="danger" onClick={() => handleAdminAction("free")}>
              Liberar
            </button>
            <button type="button" className="ghost" onClick={() => setSelected(null)}>
              Cancelar
            </button>
          </div>
        </section>
      )}

      {error && <p className="alert">{error}</p>}

      <Board
        total={raffle.total_numbers}
        tickets={tickets}
        highlighted={highlighted}
        selected={selected}
        myAlias={alias.trim()}
        eliminated={isDrawn && !animateReveal ? raffle.eliminated : []}
        winner={isDrawn && !animateReveal ? raffle.winner_number : null}
        disabled={isDrawn}
        onPick={handlePick}
      />

      {isAdmin && !isDrawn && (
        <section className="card draw-panel">
          <h2>🎰 Sorteo en vivo</h2>
          <p className="hint">
            Dos números salen "al agua" y el tercero gana. Solo participan los números pagados.
            Se necesitan al menos 3.
          </p>
          <button
            type="button"
            className="primary big"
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
      </footer>
    </main>
  );
}
