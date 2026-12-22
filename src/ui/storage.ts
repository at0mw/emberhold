/** localStorage that never throws: private windows and blocked storage simply forget. */
export function load(key: string): string | null {
  try { return localStorage.getItem(`emberhold.${key}`); } catch { return null; }
}
export function save(key: string, value: string): void {
  try { localStorage.setItem(`emberhold.${key}`, value); } catch { /* forgetting is fine */ }
}
