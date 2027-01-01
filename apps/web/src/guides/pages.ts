// The seven guide pages (v2.1.0) and their addresses. No words here: the app itself imports this file for its Guides line.
import type { Lang } from '../lib/i18n';

export const GUIDES = ['causeway', 'second-link', 'drive', 'motorbike', 'walk', 'bus', 'best-time'] as const;
export type GuideId = (typeof GUIDES)[number];

/** The languages switched on. Add one here after a person who reads it well has checked its seven pages: until then they open by
 *  address only, search engines are told not to list them, and no button, link or site map names them. */
export const GUIDE_LANGS: Lang[] = ['en'];

const PREFIX: Record<Lang, string> = { en: '', ms: '/ms', zh: '/zh', ta: '/ta' };
export const guidePath = (id: GuideId, lang: Lang): string => `${PREFIX[lang]}/${id}/`;

export function guideAt(pathname: string): { id: GuideId; lang: Lang } | null {
  const m = pathname.match(/^(?:\/(ms|zh|ta))?\/([a-z-]+)\/$/);
  const id = GUIDES.find((g) => g === m?.[2]);
  return id ? { id, lang: (m![1] as Lang | undefined) ?? 'en' } : null;
}
