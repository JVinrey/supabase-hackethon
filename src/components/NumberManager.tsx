import { useEffect, useMemo, useState, type FormEvent } from "react";
import { supabase, translateError } from "../lib/supabase";
import type { AdminTicket, Ticket, TicketStatus } from "../lib/types";
import { whatsappLink } from "../lib/whatsapp";

type Filter = "all" | "free" | "reserved" | "paid";

interface NumberManagerProps {
  raffleId: string;
  adminKey: string;
  total: number;
  /** Public tickets map; used as the refresh signal and for free numbers. */
  tickets: Map<number, Ticket>;
  disabled: boolean;
}

interface AssignForm {
  number: string;
  alias: string;
  fullName: string;
  phone: string;
  status: TicketStatus;
}

/** Organizer tool: search, filter, assign buyers and confirm payments. */
export function NumberManager({ raffleId, adminKey, total, tickets, disabled }: NumberManagerProps) {
  const [rows, setRows] = useState<AdminTicket[]>([]);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [form, setForm] = useState<AssignForm | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Refetch private details whenever the public tickets change (realtime).
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data, error: rpcError } = await supabase.rpc("admin_tickets", {
        p_raffle: raffleId,
        p_admin_key: adminKey,
      });
      if (cancelled) return;
      if (rpcError) {
        setError(translateError(rpcError.message));
        return;
      }
      setRows((data as AdminTicket[]) ?? []);
    })();
    return () => {
      cancelled = true;
    };
  }, [raffleId, adminKey, tickets]);

  const freeNumbers = useMemo(() => {
    const list: number[] = [];
    for (let n = 1; n <= total; n++) if (!tickets.has(n)) list.push(n);
    return list;
  }, [total, tickets]);

  const q = query.trim().toLowerCase();
  const filteredRows = rows.filter((r) => {
    if (filter === "reserved" && r.status !== "reserved") return false;
    if (filter === "paid" && r.status !== "paid") return false;
    if (filter === "free") return false;
    if (!q) return true;
    return (
      String(r.number) === q ||
      r.holder_alias.toLowerCase().includes(q) ||
      (r.full_name ?? "").toLowerCase().includes(q) ||
      (r.phone ?? "").includes(q.replace(/\D/g, "") || "\u0000")
    );
  });
  const filteredFree = filter === "free" || filter === "all"
    ? freeNumbers.filter((n) => !q || String(n) === q)
    : [];

  const counts = {
    all: rows.length + freeNumbers.length,
    free: freeNumbers.length,
    reserved: rows.filter((r) => r.status === "reserved").length,
    paid: rows.filter((r) => r.status === "paid").length,
  };

  function openForm(number: number, existing?: AdminTicket) {
    setError(null);
    setForm({
      number: String(number),
      alias: existing?.holder_alias ?? "",
      fullName: existing?.full_name ?? "",
      phone: existing?.phone ?? "",
      status: existing?.status ?? "reserved",
    });
  }

  async function submitForm(event: FormEvent) {
    event.preventDefault();
    if (!form) return;
    setBusy(true);
    setError(null);
    const { error: rpcError } = await supabase.rpc("admin_set_ticket", {
      p_raffle: raffleId,
      p_admin_key: adminKey,
      p_number: Number(form.number),
      p_alias: form.alias.trim() || form.fullName.trim().split(" ")[0] || "Sin nombre",
      p_full_name: form.fullName.trim() || null,
      p_phone: form.phone.trim() || null,
      p_status: form.status,
    });
    setBusy(false);
    if (rpcError) {
      setError(translateError(rpcError.message));
      return;
    }
    setForm(null);
  }

  async function setStatus(number: number, status: TicketStatus | "free") {
    setError(null);
    const { error: rpcError } = await supabase.rpc("set_ticket_status", {
      p_raffle: raffleId,
      p_admin_key: adminKey,
      p_number: number,
      p_status: status,
    });
    if (rpcError) setError(translateError(rpcError.message));
  }

  return (
    <section className="panel manager">
      <div className="panel-head">
        <h2>Gestor de números</h2>
        <p className="hint">
          Busca por nombre, teléfono o número. Los teléfonos solo los ves tú.
        </p>
      </div>

      <div className="manager-tools">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Buscar… (Ana, 0969, 23)"
          aria-label="Buscar número o comprador"
        />
        <div className="chips" role="tablist" aria-label="Filtrar por estado">
          {(
            [
              ["all", "Todos"],
              ["free", "Libres"],
              ["reserved", "Apartados"],
              ["paid", "Pagados"],
            ] as [Filter, string][]
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={filter === key}
              className={`chip ${filter === key ? "on" : ""}`}
              onClick={() => setFilter(key)}
            >
              {label} ({counts[key]})
            </button>
          ))}
        </div>
      </div>

      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}

      {form && (
        <form className="assign" onSubmit={submitForm}>
          <h3>Número #{form.number}</h3>
          <div className="row">
            <label>
              Nombre o apodo (visible en el tablero)
              <input
                required
                maxLength={30}
                value={form.alias}
                onChange={(e) => setForm({ ...form, alias: e.target.value })}
                placeholder="Ana R."
              />
            </label>
            <label>
              Nombre completo (privado)
              <input
                maxLength={80}
                value={form.fullName}
                onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                placeholder="Ana Rodríguez"
              />
            </label>
          </div>
          <div className="row">
            <label>
              Teléfono / WhatsApp (privado)
              <input
                type="tel"
                inputMode="tel"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="0969635079"
              />
            </label>
            <label>
              Estado
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value as TicketStatus })}
              >
                <option value="reserved">Apartado</option>
                <option value="paid">Pagado</option>
              </select>
            </label>
          </div>
          <div className="row">
            <button type="submit" className="btn primary" disabled={busy || disabled}>
              {busy ? "Guardando…" : "Guardar"}
            </button>
            <button type="button" className="btn ghost" onClick={() => setForm(null)}>
              Cancelar
            </button>
          </div>
        </form>
      )}

      {filteredRows.length > 0 && (
        <ul className="ticket-list">
          {filteredRows.map((r) => (
            <li key={r.number} className={`ticket-row ${r.status}`}>
              <span className="ticket-num">#{r.number}</span>
              <span className="ticket-who">
                <strong>{r.full_name || r.holder_alias}</strong>
                {r.full_name && r.full_name !== r.holder_alias && (
                  <span className="hint"> · {r.holder_alias}</span>
                )}
                {r.phone && (
                  <a
                    className="ticket-phone"
                    href={whatsappLink(r.phone, `Hola ${r.holder_alias}, te escribo por el número #${r.number} de la rifa.`)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {r.phone}
                  </a>
                )}
              </span>
              <span className={`badge ${r.status === "paid" ? "ok" : "warn"}`}>
                {r.status === "paid" ? "Pagado" : "Apartado"}
              </span>
              <span className="ticket-actions">
                {r.status === "reserved" ? (
                  <button
                    type="button"
                    className="btn primary small"
                    disabled={disabled}
                    onClick={() => setStatus(r.number, "paid")}
                  >
                    Pagado
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn small"
                    disabled={disabled}
                    onClick={() => setStatus(r.number, "reserved")}
                  >
                    Apartado
                  </button>
                )}
                <button type="button" className="btn small" disabled={disabled} onClick={() => openForm(r.number, r)}>
                  Editar
                </button>
                <button
                  type="button"
                  className="btn danger small"
                  disabled={disabled}
                  onClick={() => setStatus(r.number, "free")}
                >
                  Liberar
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}

      {filteredFree.length > 0 && (
        <div className="free-block">
          <p className="hint">Libres: toca uno para asignarlo a un comprador.</p>
          <div className="free-list">
            {filteredFree.map((n) => (
              <button
                key={n}
                type="button"
                className="chip"
                disabled={disabled}
                onClick={() => openForm(n)}
              >
                {n}
              </button>
            ))}
          </div>
        </div>
      )}

      {filteredRows.length === 0 && filteredFree.length === 0 && (
        <p className="hint">Sin resultados para esa búsqueda.</p>
      )}
    </section>
  );
}
