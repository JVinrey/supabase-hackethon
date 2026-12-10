import type { Ticket } from "../lib/types";

interface BoardProps {
  total: number;
  tickets: Map<number, Ticket>;
  /** Free numbers the participant has picked but not reserved yet. */
  picked: Set<number>;
  /** Taken number the organizer is currently managing. */
  adminSelected: number | null;
  highlighted: number | null;
  /** Numbers held under this alias get a "yours" marker on this device. */
  myAlias: string;
  eliminated: number[];
  winner: number | null;
  disabled: boolean;
  onPick: (n: number) => void;
}

/** Ten numbers per row, like a physical raffle sheet. */
export function Board({
  total,
  tickets,
  picked,
  adminSelected,
  highlighted,
  myAlias,
  eliminated,
  winner,
  disabled,
  onPick,
}: BoardProps) {
  const numbers = Array.from({ length: total }, (_, i) => i + 1);

  return (
    <div className="board" role="grid" aria-label="Tablero de números">
      {numbers.map((n) => {
        const ticket = tickets.get(n);
        const isPicked = !ticket && picked.has(n);
        const classes = ["num"];
        if (ticket) classes.push(ticket.status === "paid" ? "is-paid" : "is-reserved");
        if (isPicked) classes.push("is-picked");
        if (ticket && myAlias && ticket.holder_alias === myAlias) classes.push("is-mine");
        if (adminSelected === n) classes.push("is-admin-selected");
        if (highlighted === n) classes.push("is-highlighted");
        if (eliminated.includes(n)) classes.push("is-eliminated");
        if (winner === n) classes.push("is-winner");

        const label = ticket
          ? `Número ${n}, ${ticket.status === "paid" ? "pagado" : "apartado"} por ${ticket.holder_alias}`
          : `Número ${n}, libre`;

        return (
          <button
            key={n}
            type="button"
            className={classes.join(" ")}
            aria-label={label}
            aria-pressed={isPicked}
            disabled={disabled}
            onClick={() => onPick(n)}
          >
            <span className="num-value">{n}</span>
            {ticket && <span className="num-alias">{ticket.holder_alias}</span>}
            {isPicked && (
              <span className="num-check" aria-hidden="true">
                ✓
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
