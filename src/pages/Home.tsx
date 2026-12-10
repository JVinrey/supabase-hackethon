import { useState, type FormEvent } from "react";
import { supabase, translateError } from "../lib/supabase";
import { saveAdminKey } from "../lib/storage";

const SIZES = [50, 100, 200, 500];

export function HomePage() {
  const [name, setName] = useState("");
  const [prize, setPrize] = useState("");
  const [total, setTotal] = useState(100);
  const [price, setPrice] = useState("1");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setBusy(true);

    const { data, error: rpcError } = await supabase.rpc("create_raffle", {
      p_name: name.trim(),
      p_prize: prize.trim(),
      p_total: total,
      p_price: Number(price) || 0,
    });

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
        <h1>🎟️ Rifa Viva</h1>
        <p className="lead">
          Rifas en vivo con sorteo verificable. Cada participante ve el tablero actualizarse al
          instante y cualquiera puede comprobar que el sorteo fue justo.
        </p>
      </header>

      <form className="card form" onSubmit={handleSubmit}>
        <h2>Crear una rifa</h2>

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
            Precio por número (USD)
            <input
              type="number"
              min="0"
              step="0.5"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
            />
          </label>
        </div>

        {error && <p className="alert">{error}</p>}

        <button type="submit" className="primary" disabled={busy}>
          {busy ? "Creando…" : "Crear rifa"}
        </button>

        <p className="hint">
          Al crear la rifa, Supabase genera una semilla secreta y publica su hash SHA-256. Esa es la
          garantía de que el sorteo no se puede manipular.
        </p>
      </form>
    </main>
  );
}
