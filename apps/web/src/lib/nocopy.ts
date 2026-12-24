// No selecting, copying, right-click / long-press menu or dragging on crosslah!'s pages (owner's choice, v1.6.1).
// Typing fields (the money converter, feedback) keep select, copy and paste. The app's own Copy link buttons
// write with navigator.clipboard and are not affected. This only puts off casual copying: anyone can still read the
// page source or the published data files.
const EDITABLE = 'input, textarea, select, [contenteditable=""], [contenteditable="true"]';
const STOP = new Set(['copy', 'cut', 'contextmenu', 'selectstart', 'dragstart']);

type Closest = { closest: (s: string) => unknown } | null;

/** Whether this event on this element is stopped. */
export function blocked(type: string, el: Closest): boolean {
  if (!STOP.has(type)) return false;
  return !(el && el.closest(EDITABLE));
}

/** Listens on the whole document (capture), before the app mounts. */
export function noCopy(doc: Document = document) {
  for (const type of STOP) {
    doc.addEventListener(type, (e) => {
      const t = e.target as (Node & Partial<Element>) | null;
      const el = t && typeof t.closest === 'function' ? (t as Element) : (t?.parentElement ?? null);
      // preventDefault only: the person's own clipboard is left as it was
      if (blocked(type, el)) e.preventDefault();
    }, { capture: true });
  }
}

type Clip = { writeText: (t: string) => Promise<void> } | undefined;
/** The app's own Copy link buttons: the clipboard API, else (in-app browsers such as Instagram's, which lack it) a
 *  hidden text box copied the old way. That box is a typing field, so the block above lets it through. */
export async function copyText(text: string, clip: Clip = globalThis.navigator?.clipboard, doc: Document = document): Promise<boolean> {
  try { if (clip) { await clip.writeText(text); return true; } } catch { /* refused: try the old way */ }
  const box = doc.createElement('textarea');
  box.value = text;
  box.setAttribute('readonly', '');
  Object.assign(box.style, { position: 'fixed', top: '0', left: '0', opacity: '0' });
  doc.body.appendChild(box);
  box.select();
  let ok = false;
  try { ok = doc.execCommand('copy'); } catch { ok = false; }
  box.remove();
  return ok;
}
