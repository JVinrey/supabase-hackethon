export type TicketStatus = "reserved" | "paid";

export interface Ticket {
  raffle_id: string;
  number: number;
  holder_alias: string;
  status: TicketStatus;
  created_at: string;
}

export interface Raffle {
  id: string;
  name: string;
  prize: string;
  total_numbers: number;
  price: number;
  /** Present once migration 002 has run. */
  image_url?: string | null;
  seed_hash: string;
  seed: string | null;
  drawn_pool: number[] | null;
  eliminated: number[];
  winner_number: number | null;
  winner_alias: string | null;
  drawn_at: string | null;
  created_at: string;
}

/** Shape returned by the draw_raffle RPC. */
export interface DrawResult {
  eliminated: number[];
  winner_number: number;
  winner_alias: string | null;
  seed: string;
  drawn_pool: number[];
}
