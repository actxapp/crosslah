// The line that says the direction changed by itself, with Undo. It sits in the page under the header (never over
// the board), slides open, stays about 6 seconds (longer while you are on it), then slides closed.
import { useEffect, useRef, useState } from 'react';
import { useApp } from '../lib/store';

export interface AutoNote { id: number; text: string }
const STAY_MS = 6000;

export function DirNote({ note, onUndo, onDone }: { note: AutoNote | null; onUndo: () => void; onDone: () => void }) {
  const { t } = useApp();
  const [shown, setShown] = useState<AutoNote | null>(note); // kept while it slides closed
  const [open, setOpen] = useState(false);
  const holding = useRef(false), due = useRef(false);
  useEffect(() => {
    if (!note) { setOpen(false); return; }
    setShown(note);
    due.current = false;
    holding.current = false; // a tap that removed the last line may never have sent its blur
    const raf = requestAnimationFrame(() => setOpen(true));
    const id = setTimeout(() => { if (holding.current) due.current = true; else onDone(); }, STAY_MS);
    return () => { cancelAnimationFrame(raf); clearTimeout(id); };
  }, [note?.id]); // eslint-disable-line react-hooks/exhaustive-deps -- a new note restarts it
  const hold = (on: boolean) => {
    holding.current = on;
    if (!on && due.current) { due.current = false; onDone(); }
  };
  return (
    <div className={`dir-line${open ? ' open' : ''}`} onPointerEnter={() => hold(true)} onPointerLeave={() => hold(false)}
      onFocus={() => hold(true)} onBlur={() => hold(false)} onTransitionEnd={() => { if (!open) setShown(null); }}>
      {/* always there, so screen readers announce the line when the direction changes by itself */}
      <div className="dir-line-in">
        <p inert={!open || undefined}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4 3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7" /></svg>
          {/* only the words are announced, not the button */}
          <span role="status">{open && shown ? shown.text : null}</span>
          {shown ? <button type="button" className="dir-undo" onClick={() => { holding.current = false; onUndo(); }}>{t.undo}</button> : null}
        </p>
      </div>
    </div>
  );
}
