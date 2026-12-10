import { useEffect, useState } from "react";
import { supabase, translateError } from "../lib/supabase";
import { adminKeyFor, listAdminRaffleIds, removeAdminKey } from "../lib/storage";
import type { Raffle, Ticket } from "../lib/types";
import { TopBar } from "../components/TopBar";

interface RaffleSummary {
  raffle: Raffle;
  taken: number;
  paid: number;
}

function statusLabel(raffle: Raffle): { text: string; tone: string } {
  if (raffle.drawn_at) return { text: "Sorteada", tone: "gold" };
  if (raffle.status === "finished") return { text: "Finalizada", tone: "muted" };
  return { text: "Activa", tone: "ok" };
}

/** "Mis rifas": every raffle this device organizes. */
export function AdminPage() {
  const [items, setItems] = useState<RaffleSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  async function load() {
    const ids = listAdminRaffleIds();
    if (ids.length === 0) {
      setItems([]);
      return;
    }
    const [rafflesRes, ticketsRes] = await Promise.all([
      supabase.from("raffles").select("*").in("id", ids).order("created_at", { ascending: false }),
      supabase.from("tickets").select("raffle_id,status").in("raffle_id", ids),
    ]);
    const loadError = rafflesRes.error ?? ticketsRes.error;
    if (loadError) {
      setError(translateError(loadError.message));
      return;
    }
    const counts = new Map<string, { taken: number; paid: number }>();
    for (const t of ticketsRes.data as Pick<Ticket, "raffle_id" | "status">[]) {
      const c = counts.get(t.raffle_id) ?? { taken: 0, paid: 0 };
      c.taken += 1;
      if (t.status === "paid") c.paid += 1;
      counts.set(t.raffle_id, c);
    }
    setItems(
      (rafflesRes.data as Raffle[]).map((raffle) => ({
        raffle,
        taken: counts.get(raffle.id)?.taken ?? 0,
        paid: counts.get(raffle.id)?.paid ?? 0,
      })),
    );
  }

  useEffect(() => {
    void load();
  }, []);

  async function copyLink(id: string) {
    const url = `${window.location.origin}${window.location.pathname}#/r/${id}`;
    await navigator.clipboard.writeText(url);
    setCopiedId(id);
    window.setTimeout(() => setCopiedId(null), 2000);
  }

  async function remove(raffle: Raffle) {
    const ok = window.confirm(
      `¿Eliminar "${raffle.name}"? Se borran todos sus números. Esta acción no se puede deshacer.`,
    );
    if (!ok) return;
    const key = adminKeyFor(raffle.id);
    const { error: rpcError } = await supabase.rpc("delete_raffle", {
      p_raffle: raffle.id,
      p_admin_key: key,
    });
    if (rpcError) {
      setError(translateError(rpcError.message));
      return;
    }
    removeAdminKey(raffle.id);
    await load();
  }

  return (
    <main className="shell">
      <TopBar />

      <div className="page-head">
        <div>
          <h1>Mis rifas</h1>
          <p className="hint">Las rifas creadas desde este dispositivo.</p>
        </div>
        <a className="btn primary" href="#/">
          + Nueva rifa
        </a>
      </div>

      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}

      {items === null && <p className="hint">Cargando…</p>}

      {items !== null && items.length === 0 && (
        <section className="panel empty">
          <p>Todavía no creaste ninguna rifa desde este dispositivo.</p>
          <a className="btn primary" href="#/">
            Crear mi primera rifa
          </a>
        </section>
      )}

      <div className="raffle-grid">
        {items?.map(({ raffle, taken, paid }) => {
          const status = statusLabel(raffle);
          const pct = Math.round((taken / raffle.total_numbers) * 100);
          return (
            <article key={raffle.id} className="panel raffle-card">
              <div className="raffle-card-head">
                <h2>{raffle.name}</h2>
                <span className={`badge ${status.tone}`}>{status.text}</span>
              </div>
              <p className="raffle-card-prize">🎁 {raffle.prize}</p>
              <p className="hint">
                {taken}/{raffle.total_numbers} tomados · {paid} pagados · ${Number(raffle.price).toFixed(2)} c/u
              </p>
              <div className="bar">
                <div className="bar-taken" style={{ width: `${pct}%` }} />
                <div className="bar-paid" style={{ width: `${(paid / raffle.total_numbers) * 100}%` }} />
              </div>
              {raffle.drawn_at && raffle.winner_number !== null && (
                <p className="raffle-card-winner">
                  🏆 #{raffle.winner_number} · {raffle.winner_alias ?? "Sin nombre"}
                </p>
              )}
              <div className="row">
                <a className="btn primary small" href={`#/r/${raffle.id}`}>
                  Abrir
                </a>
                <button type="button" className="btn small" onClick={() => copyLink(raffle.id)}>
                  {copiedId === raffle.id ? "Copiado ✓" : "Copiar link"}
                </button>
                <a className="btn small" href={`#/r/${raffle.id}/editar`}>
                  Editar
                </a>
                <button type="button" className="btn danger small" onClick={() => remove(raffle)}>
                  Eliminar
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </main>
  );
}
