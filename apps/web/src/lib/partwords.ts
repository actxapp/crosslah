// The heading over the parts of the way on top of Now (v2.0.0: Shophouse). Loaded with it only.
// Malay, Chinese and Tamil still need a native speaker's eye (follow-up list).
import type { Lang } from './i18n';

export const PART_WORDS: Record<Lang, { parts: (c: string) => string }> = {
  en: { parts: (c) => `${c}, part by part` },
  ms: { parts: (c) => `${c}, bahagian demi bahagian` },
  zh: { parts: (c) => `${c}，分段看` },
  ta: { parts: (c) => `${c}, பகுதி வாரியாக` },
};
