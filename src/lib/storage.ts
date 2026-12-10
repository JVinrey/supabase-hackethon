const ADMIN_PREFIX = "rifa-viva:admin:";
const ALIAS_KEY = "rifa-viva:alias";

export function adminKeyFor(raffleId: string): string | null {
  return localStorage.getItem(ADMIN_PREFIX + raffleId);
}

export function saveAdminKey(raffleId: string, key: string): void {
  localStorage.setItem(ADMIN_PREFIX + raffleId, key);
}

export function loadAlias(): string {
  return localStorage.getItem(ALIAS_KEY) ?? "";
}

export function saveAlias(alias: string): void {
  localStorage.setItem(ALIAS_KEY, alias);
}
