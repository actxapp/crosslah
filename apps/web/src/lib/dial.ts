// The dial's shapes, as tools/brand/logo.mjs generates them for icon.svg and the splash; keep them in step.
// Five arcs, one per traffic level; the needle rests in the first and gauge.ts turns it.
export const DIAL_ARCS = [
  'M15.09 46.16A18 18 0 0 1 14.7 35.04',
  'M15.56 32.68A18 18 0 0 1 23 24.41',
  'M25.26 23.31A18 18 0 0 1 36.35 22.53',
  'M38.74 23.31A18 18 0 0 1 47.26 30.46',
  'M48.44 32.68A18 18 0 0 1 48.91 46.16',
] as const;
export const DIAL_NEEDLE = 'M19.19 42.26L31.58 37.63L32.42 42.37Z';
/** arc colours on the blue tile and in dark mode */
export const DIAL_COLORS = ['#3fc489', '#9bd25a', '#f2c94c', '#ff9a4a', '#ff6b6b'] as const;
