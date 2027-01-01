// What the app keeps on the phone. Some browsers block localStorage (cookies off, some private windows) and then even
// reading it throws: here nothing throws, and what could not be kept is kept for this visit only.
import type { KV } from '../tracker/visits';

export function phoneStore(real: () => KV): KV {
  const visit = new Map<string, string>(); // only what the browser would not take
  return {
    getItem(k) {
      const v = visit.get(k);
      if (v !== undefined) return v;
      try { return real().getItem(k); } catch { return null; }
    },
    setItem(k, v) {
      try { real().setItem(k, v); visit.delete(k); } catch { visit.set(k, v); }
    },
    removeItem(k) {
      visit.delete(k);
      try { real().removeItem(k); } catch { /* nothing was kept there */ }
    },
  };
}
export const phone = phoneStore(() => localStorage);
