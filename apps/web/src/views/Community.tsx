// Now screen: how many people use crosslah today, an invite to share, and "tell a friend" links.
// Numbers come from community.json in the live bundle (refreshed each minute). Under EARLY people a day it shows
// an invite instead of a small number.
import { useState } from 'react';
import { useApp } from '../lib/store';
import { shareLinks } from '../lib/share';
import { platformOf } from '../lib/hello';
import StoryShare from './StoryShare';
import { CrossingList } from './MyCrossing';
import { CROSSING_WORDS } from '../lib/i18n-crossing';

const EARLY = 50;
const SITE = 'https://crosslah.app/';

export default function Community({ sharing, onShare, tripsVersion = 0 }: { sharing: boolean; onShare: () => void; tripsVersion?: number }) {
  const { t, community, lang } = useApp();
  const [copied, setCopied] = useState(false);
  const early = !community || community.people_today < EARLY;
  const links = shareLinks(SITE, t.shareText);
  const mobile = platformOf(navigator.userAgent) !== 'desktop';
  const more = async () => {
    try {
      if (navigator.share) { await navigator.share({ title: 'crosslah', text: t.shareText, url: links.share }); return; }
      await navigator.clipboard.writeText(links.share);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch { /* cancelled */ }
  };
  const shared = community?.shared_today ?? 0;

  const ask = sharing ? (
    <>
      <p className="comm-thanks" role="status">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 6 9 17l-5-5" /></svg>{t.sharingThanks}
      </p>
      <p className="small share-new">{CROSSING_WORDS[lang].shareNew}</p>
    </>
  ) : (
    <div className="comm-ask">
      <button type="button" className="btn primary" onClick={onShare}>{t.helpShare}</button>
      <p className="muted small">{t.helpShareNote}</p>
      <p className="small share-new">{CROSSING_WORDS[lang].shareNew}</p>
    </div>
  );

  return (
    <>
      <section className="comm" aria-labelledby="h-comm">
        {early ? (
          <>
            <h2 id="h-comm" className="section-h">{t.earlyH}</h2>
            <p>{t.earlyBody}</p>
          </>
        ) : (
          <>
            <h2 id="h-comm" className="sr-only">{t.truerH}</h2>
            <div className="comm-stats">
              <p><strong key={community!.people_today}>{community!.people_today.toLocaleString('en-SG')}</strong><span>{t.peopleTodayL}</span></p>
              {shared !== 0 ? (
                <p className="live"><strong key={shared}><i aria-hidden="true" />{shared < 0 ? t.aFew : shared.toLocaleString('en-SG')}</strong><span>{t.sharedTodayL}</span></p>
              ) : null}
            </div>
            <p><b>{t.truerH}</b> {t.truerBody}</p>
          </>
        )}
        {ask}
      </section>
      <CrossingList version={tripsVersion} />
      <section className="comm comm-share" aria-labelledby="h-tell">
        <h2 id="h-tell" className="section-h">{t.tellFriend}</h2>
        <div className="comm-links">
          <StoryShare label={t.shareImage} />
          <a href={links.whatsapp} target="_blank" rel="noopener noreferrer">WhatsApp</a>
          <a href={links.telegram} target="_blank" rel="noopener noreferrer">Telegram</a>
          {mobile ? <a href={links.messenger}>Messenger</a> : null}
          <a href={links.x} target="_blank" rel="noopener noreferrer">X</a>
          <a href={links.facebook} target="_blank" rel="noopener noreferrer">Facebook</a>
          <button type="button" onClick={more}>{copied ? t.linkCopied : t.shareMore}</button>
        </div>
        {mobile ? <p className="muted small comm-tip">{t.storyTip}</p> : null}
      </section>
    </>
  );
}
