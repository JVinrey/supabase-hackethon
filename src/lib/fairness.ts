/**
 * Browser-side replica of the draw_raffle SQL function, so anyone can verify
 * a published result. The two implementations MUST stay identical:
 *
 *   pool = paid numbers sorted ascending, joined with ","
 *   for i in 0, 1, 2:
 *     h    = sha256(`${seed}:${pool}:${i}`) as lowercase hex
 *     idx  = parseInt(h.slice(0, 8), 16) % remaining.length
 *     pick = remaining[idx]; remove it from remaining
 *   picks 0 and 1 are eliminated, pick 2 is the winner.
 */

export async function sha256Hex(message: string): Promise<string> {
  const bytes = new TextEncoder().encode(message);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export interface RecomputedDraw {
  eliminated: number[];
  winner: number;
}

export async function recomputeDraw(seed: string, pool: number[]): Promise<RecomputedDraw> {
  const sorted = [...pool].sort((a, b) => a - b);
  const csv = sorted.join(",");
  let remaining = [...sorted];
  const eliminated: number[] = [];
  let winner = -1;

  for (let i = 0; i < 3; i++) {
    const hash = await sha256Hex(`${seed}:${csv}:${i}`);
    const idx = parseInt(hash.slice(0, 8), 16) % remaining.length;
    const pick = remaining[idx];
    if (i < 2) {
      eliminated.push(pick);
      remaining = remaining.filter((n) => n !== pick);
    } else {
      winner = pick;
    }
  }

  return { eliminated, winner };
}
