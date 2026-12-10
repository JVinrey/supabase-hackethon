const ADMIN_PREFIX = "rifa-viva:admin:";
const ALIAS_KEY = "rifa-viva:alias";
const PHONE_KEY = "rifa-viva:phone";

export function adminKeyFor(raffleId: string): string | null {
  return localStorage.getItem(ADMIN_PREFIX + raffleId);
}

export function saveAdminKey(raffleId: string, key: string): void {
  localStorage.setItem(ADMIN_PREFIX + raffleId, key);
}

export function removeAdminKey(raffleId: string): void {
  localStorage.removeItem(ADMIN_PREFIX + raffleId);
}

/** Ids of every raffle this device organizes. */
export function listAdminRaffleIds(): string[] {
  const ids: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key?.startsWith(ADMIN_PREFIX)) ids.push(key.slice(ADMIN_PREFIX.length));
  }
  return ids;
}

export function loadAlias(): string {
  return localStorage.getItem(ALIAS_KEY) ?? "";
}

export function saveAlias(alias: string): void {
  localStorage.setItem(ALIAS_KEY, alias);
}

export function loadPhone(): string {
  return localStorage.getItem(PHONE_KEY) ?? "";
}

export function savePhone(phone: string): void {
  localStorage.setItem(PHONE_KEY, phone);
}
