import type { ReactNode } from "react";
import { listAdminRaffleIds } from "../lib/storage";

interface TopBarProps {
  /** Right-side content, e.g. the live viewers pill. */
  children?: ReactNode;
}

/** Brand + navigation shared by every page. */
export function TopBar({ children }: TopBarProps) {
  const organizes = listAdminRaffleIds().length > 0;
  return (
    <header className="topbar">
      <a className="brand" href="#/">
        <span className="brand-mark" aria-hidden="true">
          🎟️
        </span>
        Rifa Viva
      </a>
      <nav className="topnav" aria-label="Navegación">
        {organizes && (
          <a className="navlink" href="#/admin">
            Mis rifas
          </a>
        )}
        {children}
      </nav>
    </header>
  );
}
