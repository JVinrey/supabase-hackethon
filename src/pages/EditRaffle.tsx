import { useEffect, useState, type FormEvent } from "react";
import { supabase, translateError } from "../lib/supabase";
import { adminKeyFor } from "../lib/storage";
import type { Raffle, RaffleStatus } from "../lib/types";
import { TopBar } from "../components/TopBar";

interface EditRafflePageProps {
  raffleId: string;
}

export function EditRafflePage({ raffleId }: EditRafflePageProps) {
  const adminKey = adminKeyFor(raffleId);
  const [loaded, setLoaded] = useState(false);
  const [name, setName] = useState("");
  const [prize, setPrize] = useState("");
  const [description, setDescription] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [price, setPrice] = useState("0");
  const [phone, setPhone] = useState("");
  const [status, setStatus] = useState<RaffleStatus>("active");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data, error: loadError } = await supabase
        .from("raffles")
        .select("*")
        .eq("id", raffleId)
        .maybeSingle();
      if (cancelled) return;
      if (loadError || !data) {
        setError(loadError ? translateError(loadError.message) : "La rifa no existe.");
        return;
      }
      const raffle = data as Raffle;
      setName(raffle.name);
      setPrize(raffle.prize);
      setDescription(raffle.description ?? "");
      setImageUrl(raffle.image_url ?? "");
      setPrice(String(Number(raffle.price)));
      setPhone(raffle.organizer_phone ?? "");
      setStatus(raffle.status ?? "active");
      setLoaded(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [raffleId]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!adminKey) return;
    setError(null);
    setBusy(true);
    const { error: rpcError } = await supabase.rpc("update_raffle", {
      p_raffle: raffleId,
      p_admin_key: adminKey,
      p_name: name.trim(),
      p_prize: prize.trim(),
      p_price: Number(price) || 0,
      p_image_url: imageUrl.trim() || null,
      p_description: description.trim() || null,
      p_organizer_phone: phone.trim() || null,
      p_status: status,
    });
    setBusy(false);
    if (rpcError) {
      setError(translateError(rpcError.message));
      return;
    }
    window.location.hash = `#/r/${raffleId}`;
  }

  if (!adminKey) {
    return (
      <main className="shell">
        <TopBar />
        <div className="panel alert">Solo el organizador puede editar esta rifa desde su dispositivo.</div>
        <a className="link" href={`#/r/${raffleId}`}>
          Ver la rifa
        </a>
      </main>
    );
  }

  return (
    <main className="shell">
      <TopBar />

      <div className="page-head">
        <div>
          <h1>Editar rifa</h1>
          <p className="hint">Los cambios se ven al instante en todos los dispositivos.</p>
        </div>
        <a className="btn ghost" href={`#/r/${raffleId}`}>
          Volver
        </a>
      </div>

      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}

      {loaded && (
        <form className="panel form" onSubmit={handleSubmit}>
          <label>
            Nombre de la rifa
            <input required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
          </label>

          <label>
            Premio
            <input required maxLength={120} value={prize} onChange={(e) => setPrize(e.target.value)} />
          </label>

          <label>
            Descripción (opcional)
            <textarea
              rows={3}
              maxLength={500}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Fecha del sorteo, cómo pagar, a quién ayuda…"
            />
          </label>

          <label>
            Foto del premio (link, opcional)
            <input
              type="url"
              inputMode="url"
              value={imageUrl}
              onChange={(e) => setImageUrl(e.target.value)}
              placeholder="https://…/foto.jpg"
            />
          </label>

          <div className="row">
            <label>
              Valor del boleto (USD)
              <input
                type="number"
                min="0"
                step="0.5"
                inputMode="decimal"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
              />
            </label>

            <label>
              WhatsApp del organizador (con código de país)
              <input
                type="tel"
                inputMode="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="593969635079"
              />
            </label>
          </div>

          <label>
            Estado
            <select value={status} onChange={(e) => setStatus(e.target.value as RaffleStatus)}>
              <option value="active">Activa (se pueden apartar números)</option>
              <option value="finished">Finalizada (tablero cerrado)</option>
            </select>
          </label>

          <button type="submit" className="btn primary big" disabled={busy}>
            {busy ? "Guardando…" : "Guardar cambios"}
          </button>
        </form>
      )}
    </main>
  );
}
