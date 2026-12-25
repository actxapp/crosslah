// Tests only: a canvas stand-in that records what is painted; text is half its font size wide per character.
export type Call = [string, unknown[], { font: string; align: string }];
export const pxOf = (f: string) => Number(/(\d+(?:\.\d+)?)px/.exec(f)?.[1] ?? 10);
export function fakeCtx() {
  const calls: Call[] = [];
  const state: Record<string, unknown> = { font: '10px x', textAlign: 'left' };
  const grad = { addColorStop: () => {} };
  const ctx = new Proxy(state, {
    get(tg, p: string) {
      if (p in tg) return tg[p];
      if (p === 'measureText') return (s: string) => ({ width: [...s].length * pxOf(String(tg.font)) * 0.5 });
      if (p === 'createLinearGradient' || p === 'createRadialGradient') return () => grad;
      return (...a: unknown[]) => { calls.push([p, a, { font: String(tg.font), align: String(tg.textAlign) }]); };
    },
    set(tg, p: string, v) { tg[p] = v; return true; },
  });
  (globalThis as { Path2D?: unknown }).Path2D ??= class { constructor(public d?: string) {} };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, calls };
}
/** every painted text with its box: left, right, top (0.75 em over the baseline) and bottom (0.25 em under) */
export function texts(calls: Call[]) {
  return calls.filter((c) => c[0] === 'fillText').map(([, [text, x, y], st]) => {
    const px = pxOf(st.font), w = [...String(text)].length * px * 0.5;
    const left = st.align === 'center' ? Number(x) - w / 2 : st.align === 'right' ? Number(x) - w : Number(x);
    return { text: String(text), px, left, right: left + w, top: Number(y) - 0.75 * px, bottom: Number(y) + 0.25 * px };
  });
}
