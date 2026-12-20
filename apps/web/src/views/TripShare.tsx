// "Share as image" for your own crossing (lib/tripcard.ts), through the phone's share sheet or saved.
// The PNG is made ahead of the tap, as in StoryShare: Safari only opens the share sheet straight from a tap.
import { useEffect, useRef, useState } from 'react';
import { useApp } from '../lib/store';
import { cardFits, shareOrSave, type MadeCard } from '../lib/storycard';
import { tripModel, tripPng } from '../lib/tripcard';
import type { Trip } from '../tracker/trip';

function save(f: File) {
  const u = URL.createObjectURL(f);
  const a = document.createElement('a');
  a.href = u; a.download = f.name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(u), 10_000);
}

export default function TripShare({ trip }: { trip: Trip }) {
  const { t, lang, theme } = useApp();
  const png = useRef<MadeCard | null>(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let gone = false;
    setReady(false);
    const m = tripModel(trip, lang, t);
    tripPng(m, theme)
      .then((b) => { if (!gone) { png.current = { file: new File([b], m.file, { type: 'image/png' }), lang, theme }; setReady(true); } })
      .catch(() => { if (!gone) png.current = null; });
    return () => { gone = true; };
  }, [trip, lang, theme, t]);

  const go = async () => {
    const p = png.current;
    if (!p || !cardFits(p, lang, theme) || busy) return;
    setBusy(true);
    try { await shareOrSave(p.file, { nav: navigator, save }); } finally { setBusy(false); }
  };
  return (
    <button type="button" className="btn comm-story xing-share" onClick={go} disabled={!ready || busy}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="3" width="16" height="18" rx="3" /><path d="M8 16l3-3 2 2 3-4" /></svg>
      {t.shareImage}
    </button>
  );
}
