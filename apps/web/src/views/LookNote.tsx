// "crosslah! has a new look.": once the looks came, for people who knew the old one (lib/looknote.ts says for whom and how long).
import { useState } from 'react';
import { LOOK_WORDS } from '../lib/i18n-looks';
import { noteDone } from '../lib/looknote';
import { useApp } from '../lib/store';

export function LookNote({ due }: { due: boolean }) {
  const { t, lang, setLook } = useApp();
  const [open, setOpen] = useState(due);
  if (!open) return null;
  const w = LOOK_WORDS[lang], done = () => { noteDone(); setOpen(false); };
  return (
    <div className="dir-line open look-note">
      <div className="dir-line-in">
        <div className="look-note-in" role="note">
          <p>{w.noteSay}</p>
          <button type="button" className="dir-undo look-note-x" aria-label={t.closeCam} onClick={done}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg></button>
          <div>
            <button type="button" className="dir-undo" onClick={() => { setLook('classic'); done(); }}>{w.noteBack}</button>
            <a className="dir-undo" href="#/settings" onClick={done}>{w.noteAll}</a>
          </div>
        </div>
      </div>
    </div>
  );
}
