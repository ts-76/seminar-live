export type Peer = { guest?: string; last?: number };
export function presence(states: unknown[]) {
  const users = new Set<string>();
  for (const state of states) {
    const guest = (state as Peer | null)?.guest;
    if (guest) users.add(guest);
  }
  return users.size;
}
export const retention = 30 * 86400000;
