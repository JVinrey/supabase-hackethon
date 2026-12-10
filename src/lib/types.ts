export type TicketStatus = "reserved" | "paid";

export interface Ticket {
  raffle_id: string;
  number: number;
  holder_alias: string;
  status: TicketStatus;
  created_at: string;
}

export type RaffleStatus = "active" | "finished";

export interface Raffle {
  id: string;
  name: string;
  prize: string;
  total_numbers: number;
  price: number;
  seed_hash: string;
  seed: string | null;
  drawn_pool: number[] | null;
  eliminated: number[];
  winner_number: number | null;
  winner_alias: string | null;
  drawn_at: string | null;
  created_at: string;
  /** The fields below exist once migration 002 has run. */
  image_url?: string | null;
  description?: string | null;
  organizer_phone?: string | null;
  status?: RaffleStatus;
}

/** Shape returned by the draw_raffle RPC. */
export interface DrawResult {
  eliminated: number[];
  winner_number: number;
  winner_alias: string | null;
  seed: string;
  drawn_pool: number[];
}

/** Row returned by the admin_tickets RPC (organizer only). */
export interface AdminTicket {
  number: number;
  holder_alias: string;
  status: TicketStatus;
  full_name: string | null;
  phone: string | null;
  created_at: string;
}
