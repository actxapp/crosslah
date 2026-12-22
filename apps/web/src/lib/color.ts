// Contrast by the WCAG formula, and the readable ink for text sitting on a colour.
export const INK_DARK = '#0e1b2b';

function lum(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f((n >> 16) & 255) + 0.7152 * f((n >> 8) & 255) + 0.0722 * f(n & 255);
}

/** WCAG contrast ratio of two #rrggbb colours, 1 to 21 */
export function contrast(a: string, b: string): number {
  const x = lum(a), y = lum(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** the app's dark ink or white, whichever reads better on `bg` */
export const textOn = (bg: string): string => (contrast(INK_DARK, bg) >= contrast('#ffffff', bg) ? INK_DARK : '#ffffff');
