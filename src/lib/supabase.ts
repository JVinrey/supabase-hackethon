import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

/** False when the env vars are missing; App renders a setup message instead of crashing. */
export const isConfigured = Boolean(url && anonKey);

export const supabase = createClient(url ?? "http://localhost", anonKey ?? "missing-anon-key");

/** Maps the raw error messages raised by the SQL functions to Spanish UI copy. */
export function translateError(message: string): string {
  const known: Record<string, string> = {
    "number already taken": "Ese número ya fue tomado.",
    "raffle already drawn": "La rifa ya fue sorteada.",
    "number out of range": "Ese número no existe en esta rifa.",
    "raffle not found": "La rifa no existe.",
    "invalid admin key": "No tienes permiso de organizador en esta rifa.",
    "need at least 3 paid tickets to draw": "Se necesitan al menos 3 números pagados para sortear.",
    "raffle finished": "La rifa está finalizada.",
  };
  if (known[message]) return known[message];
  if (/Could not find the function|does not exist/i.test(message)) {
    return "Falta aplicar la migración 002 en Supabase (supabase/migrations/002_organizer_features.sql).";
  }
  return message;
}
