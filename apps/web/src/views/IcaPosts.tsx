import { useLayoutEffect, useRef, useState } from 'react';
import { useApp } from '../lib/store';

// ICA's own posts on its official Facebook Page, through Meta's Page Plugin. Nothing from Facebook loads (no
// requests, no cookies) until the visitor taps "Show", on every visit: the choice is deliberately not remembered.
const PAGE = 'https://www.facebook.com/Immigration.Checkpoints.Authority/';

export function IcaPosts() {
  const { t } = useApp();
  const [on, setOn] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    if (on && box.current) setW(Math.max(180, Math.min(500, Math.floor(box.current.clientWidth))));
  }, [on]);
  const set = setOn;
  const src = `https://www.facebook.com/plugins/page.php?${new URLSearchParams({
    href: PAGE, tabs: 'timeline', width: String(w), height: '560', small_header: 'true', hide_cover: 'true',
    show_facepile: 'false', adapt_container_width: 'true',
  })}`;
  return (
    <section className="ica" aria-labelledby="h-ica">
      <h2 id="h-ica" className="section-h">{t.icaH}</h2>
      {on ? (
        <>
          <div ref={box} className="ica-frame">
            {w ? (
              <iframe title={t.icaFrame} src={src} width={w} height={560} loading="lazy"
                sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox"
                referrerPolicy="strict-origin-when-cross-origin" />
            ) : null}
          </div>
          <p className="muted small ica-foot">
            {t.icaSource} <button type="button" className="link-btn" onClick={() => set(false)}>{t.icaHide}</button>
          </p>
        </>
      ) : (
        <>
          <p className="ica-lede">{t.icaLede}</p>
          <button type="button" className="btn ica-show" onClick={() => set(true)}>{t.icaShow}</button>
          <p className="muted small">{t.icaCookies} <a href={PAGE} target="_blank" rel="noopener noreferrer">{t.icaOpen}</a></p>
        </>
      )}
    </section>
  );
}
