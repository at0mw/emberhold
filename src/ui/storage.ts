/** localStorage that never throws: private windows and blocked storage simply forget. */
export function load(key: string): string | null {
  try { return localStorage.getItem(`emberhold.${key}`); } catch { return null; }
}
/** Whether this browser had anything of ours when the page opened. */
export const hasPlayed = (() => { try { return Object.keys(localStorage).some((key) => key.startsWith('emberhold.')); } catch { return false; } })();
export function save(key: string, value: string): void {
  try { localStorage.setItem(`emberhold.${key}`, value); } catch { /* forgetting is fine */ }
}
/** Left behind for the page that follows: '1' leads past the title into a new game, 'loaded' into the save just chosen. */
export const STRAIGHT_IN = 'straightIn';
