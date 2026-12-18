import { useEffect, useRef, useState } from 'react';
import { useApp } from '../lib/store';
import { currentWay, onInstallChange, promptInstall, type InstallWay } from '../lib/install';

export type InstallResult = 'added' | 'refused' | 'gotit';

/** This device's install way, kept current when the browser's install box becomes available or the app gets installed. */
export function useInstallWay(): InstallWay {
  const [way, setWay] = useState(currentWay);
  useEffect(() => onInstallChange(() => setWay(currentWay())), []);
  return way;
}

const SHARE = <svg className="ios-share" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12M8 7l4-4 4 4M6 11H5v10h14V11h-1" /></svg>;

/** The one-time invite (from: 'invite') or the same help opened from Settings. */
export function InstallSheet({ from, onClose }: { from: 'invite' | 'settings'; onClose: (r: InstallResult) => void }) {
  const { t } = useApp();
  const way = useInstallWay();
  const ref = useRef<HTMLElement>(null);
  const [copied, setCopied] = useState(false);
  // focus moves only when the visitor opened it (Settings); the uninvited invite never takes focus from what they are doing
  useEffect(() => {
    if (from !== 'settings') return;
    const back = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    return () => back?.focus?.();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (way === 'installed') onClose('added'); }, [way]); // eslint-disable-line react-hooks/exhaustive-deps
  const add = async () => {
    const r = await promptInstall();
    if (r === 'accepted') onClose('added');
    else if (r === 'dismissed') onClose('refused');
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(location.origin + '/'); setCopied(true); } catch { /* not allowed here */ }
  };
  const no = () => onClose('refused');
  const steps = way === 'ios' ? (
    <ol className="install-steps">
      <li>{SHARE}{t.installIos1}</li>
      <li><span className="ios-plus" aria-hidden="true">+</span>{t.installIos2}</li>
    </ol>
  ) : way === 'inapp' ? <p>{t.installInapp}</p>
    : way === 'android-menu' ? <p>{t.installAndroid}</p>
    : way === 'mac-safari' ? <p>{t.installMac}</p>
    : way === 'none' ? <p>{t.installNone}</p> : null;
  return (
    <section ref={ref} tabIndex={-1} className="consent first install" role="dialog" aria-modal="false" aria-labelledby="install-h"
      onKeyDown={(e) => { if (e.key === 'Escape') no(); }}>
      <div className="install-top">
        <img src="/icon-180.png" alt="" width="44" height="44" />
        <div>
          <h2 id="install-h">{t.installH}</h2>
          <p>{t.installBody}</p>
        </div>
      </div>
      {steps}
      <div className="row">
        {way === 'prompt' ? <button className="btn primary" type="button" onClick={add}>{t.installAdd}</button> : null}
        {way === 'ios' ? <button className="btn primary" type="button" onClick={() => onClose('gotit')}>{t.installGotIt}</button> : null}
        {way === 'inapp' ? <button className="btn primary" type="button" onClick={copy} aria-live="polite">{copied ? t.installCopied : t.installCopy}</button> : null}
        <button className="btn ghost" type="button" onClick={no}>{from === 'invite' ? t.notNow : t.installClose}</button>
      </div>
    </section>
  );
}
