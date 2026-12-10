import { useState, type FormEvent } from "react";
import { supabase, translateError } from "../lib/supabase";
import { saveAdminKey } from "../lib/storage";

const SIZES = [50, 100, 200, 500];

export function HomePage() {
  const [name, setName] = useState("");
  const [prize, setPrize] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [total, setTotal] = useState(100);
  const [price, setPrice] = useState("1");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setBusy(true);

    const params: Record<string, unknown> = {
      p_name: name.trim(),
      p_prize: prize.trim(),
      p_total: total,
      p_price: Number(price) || 0,
    };
    // Only sent when filled, so the app also works before migration 002.
    if (imageUrl.trim()) params.p_image_url = imageUrl.trim();

    const { data, error: rpcError } = await supabase.rpc("create_raffle", params);

    setBusy(false);
    if (rpcError) {
      setError(translateError(rpcError.message));
      return;
    }

    const result = data as { raffle_id: string; admin_key: string };
    saveAdminKey(result.raffle_id, result.admin_key);
    window.location.hash = `#/r/${result.raffle_id}`;
  }

  return (
    <main className="shell">
      <header className="hero">
        <span className="brand">
          <span className="brand-mark" aria-hidden="true">
            🎟️
          </span>
          Rifa Viva
        </span>
        <h1>Rifas en vivo con sorteo verificable</h1>
        <p className="lead">
          Compartís un link, todos eligen sus números desde el celular y ven el tablero
          actualizarse al instante. Cuando se sortea, cualquiera puede comprobar que fue limpio.
        </p>
        <ul className="features" aria-label="Características">
          <li>
            <span className="dot" aria-hidden="true" />
            Tablero en tiempo real
          </li>
          <li>
            <span className="dot" aria-hidden="true" />
            Sorteo de tres giros
          </li>
          <li>
            <span className="dot" aria-hidden="true" />
            Resultado verificable
          </li>
        </ul>
      </header>

      <form className="panel form" onSubmit={handleSubmit}>
        <div className="panel-head">
          <h2>Crear una rifa</h2>
          <p className="hint">Lista en diez segundos. Después solo compartís el link.</p>
        </div>

        <label>
          Nombre de la rifa
          <input
            required
            maxLength={80}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Rifa pro viaje de curso"
          />
        </label>

        <label>
          Premio
          <input
            required
            maxLength={120}
            value={prize}
            onChange={(e) => setPrize(e.target.value)}
            placeholder="Una bicicleta"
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
            Cantidad de números
            <select value={total} onChange={(e) => setTotal(Number(e.target.value))}>
              {SIZES.map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
          </label>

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
        </div>

        {error && (
          <p className="alert" role="alert">
            {error}
          </p>
        )}

        <button type="submit" className="btn primary big" disabled={busy}>
          {busy ? "Creando…" : "Crear rifa"}
        </button>

        <p className="hint">
          Al crearla, la base de datos genera una semilla secreta y publica su hash SHA-256. Esa es
          la garantía de que el sorteo no se puede manipular.
        </p>
      </form>

      <footer className="footer">
        <span className="made-with">Hecho con Supabase · Postgres · RLS · Realtime</span>
      </footer>
    </main>
  );
}
