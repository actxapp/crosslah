// Now screen: how many people use crosslah today, an invite to share, and "tell a friend": Send link, Share picture.
// Numbers come from community.json in the live bundle (refreshed each minute). Under EARLY people a day it shows
// an invite instead of a small number.
import { copyText } from '../lib/nocopy';
import { useEffect, useRef, useState } from 'react';
import { lsGet, useApp } from '../lib/store';
import { shareLinks } from '../lib/share';
import { platformOf } from '../lib/hello';
import { useStoryInput } from './useStoryInput';
import { SHARE_WORDS } from '../lib/i18n-share';
import { festiveFor } from '../lib/festive';
import { defaultLook, LOOK_KEY } from '../lib/story/looks';
import type { SharePick } from './sheet';
import { CrossingList } from './MyCrossing';
import { CROSSING_WORDS } from '../lib/i18n-crossing';

const EARLY = 50;
const SITE = 'https://crosslah.app/';

/** "Share picture": its icon is the picture itself, small, in the look the sheet will open on. */
function PicButton({ onOpen }: { onOpen: () => void }) {
  const { t, lang, theme, now } = useApp();
  const sw = SHARE_WORDS[lang];
  const story = useStoryInput();
  const cv = useRef<HTMLCanvasElement>(null);
  const fest = festiveFor(now);
  const look = defaultLook(fest, lsGet(LOOK_KEY, null), theme);
  useEffect(() => {
    let gone = false;
    import('../lib/story/index').then(async (l) => {
      await l.fontsReady();
      const s = l.storyModel({ ...story.input, lang }, t);
      if (!gone && s && cv.current) l.thumb(cv.current, (c) => l.drawLook(c, s, look, t, fest));
    }).catch(() => {});
    return () => { gone = true; };
    // story.key stands for story.input
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [story.key, lang, t, look, fest]);
  return (
    // no picture without up-to-date times (storyModel needs the gauge), as before v1.6.8
    <button type="button" className="comm-btn" onClick={onOpen} disabled={!story.input.gauge}>
      <canvas ref={cv} className="pic-thumb" width={52} height={92} aria-hidden="true" />
      {sw.sharePicture}
    </button>
  );
}

export default function Community({ sharing, onShare, tripsVersion = 0, onSharePic }: { sharing: boolean; onShare: () => void; tripsVersion?: number; onSharePic: (p: SharePick) => void }) {
  const { t, community, lang } = useApp();
  const sw = SHARE_WORDS[lang];
  const [copied, setCopied] = useState(false);
  const early = !community || community.people_today < EARLY;
  const links = shareLinks(SITE, t.shareText);
  const mobile = platformOf(navigator.userAgent) !== 'desktop';
  const more = async () => {
    try {
      if (navigator.share) { await navigator.share({ title: 'crosslah!', text: t.shareText, url: links.share }); return; }
      if (!(await copyText(links.share))) return;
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
      <CrossingList version={tripsVersion} onSharePic={onSharePic} />
      <section className="comm comm-share" aria-labelledby="h-tell">
        <h2 id="h-tell" className="section-h">{t.tellFriend}</h2>
        <div className="comm-links">
          {/* the link through the phone's own share sheet (or copied where there is none), and the picture */}
          <button type="button" className="comm-btn" onClick={more}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1" /><path d="M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1" /></svg>
            {copied ? t.linkCopied : sw.sendLink}
          </button>
          <PicButton onOpen={() => onSharePic({ mode: 'times' })} />
        </div>
        {mobile ? <p className="muted small comm-tip">{t.storyTip}</p> : null}
      </section>
    </>
  );
}
