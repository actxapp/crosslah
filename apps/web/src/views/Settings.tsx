import { useState } from 'react';
import type { Lang } from '../lib/i18n';
import { useApp, type ThemePref } from '../lib/store';
import { Seg } from '../ui';
import { LegalLinks } from './Legal';
import { APP_COMMIT, APP_VERSION } from '../lib/update';
import type { ShareStatus } from '../tracker/sharing';

export default function Settings({ share, onShare, onPause, onRenewId }: { share: ShareStatus; onShare: () => void; onPause: () => void; onRenewId: () => Promise<boolean> }) {
  const { t, themePref, setThemePref, lang, setLang } = useApp();
  const [renew, setRenew] = useState<'idle' | 'busy' | 'done' | 'fail'>('idle');
  const doRenew = async () => {
    setRenew('busy');
    setRenew((await onRenewId().catch(() => false)) ? 'done' : 'fail');
  };
  return (
    <div className="view">
      <h1 className="view-h">{t.settings}</h1>
      <section>
        <h2 className="section-h">{t.theme}</h2>
        <Seg<ThemePref> label={t.theme} value={themePref} onChange={setThemePref}
          options={[{ v: 'system', label: t.themeSystem }, { v: 'light', label: t.themeLight }, { v: 'dark', label: t.themeDark }]} />
      </section>
      <section>
        <h2 className="section-h">{t.language}</h2>
        <Seg<Lang> label={t.language} value={lang} onChange={setLang}
          options={[{ v: 'en', label: 'English' }, { v: 'ms', label: 'Bahasa Melayu' }, { v: 'zh', label: '中文' }, { v: 'ta', label: 'தமிழ்' }]} />
      </section>
      <details className="fold">
        <summary>{t.locSharing} <span className="muted">{share.state === 'on' ? t.sharing : share.state === 'paused' ? t.paused : t.shareOff}</span></summary>
        {share.pending ? <p className="muted small">{share.pending} {t.pending}</p> : null}
        <div className="row">
          {share.state === 'on' ? <button className="btn" type="button" onClick={onPause}>{t.pause}</button> : <button className="btn" type="button" onClick={onShare}>{t.share}</button>}
        </div>
        <h3 className="chart-h">{t.newId}</h3>
        <p className="muted small">{t.newIdNote}</p>
        <div className="row">
          <button className="btn ghost" type="button" onClick={doRenew} disabled={renew === 'busy'}>{renew === 'busy' ? '…' : t.newId}</button>
        </div>
        <p className="small" role="status">{renew === 'done' ? t.newIdDone : renew === 'fail' ? t.newIdFail : ''}</p>
        <ul className="muted small bullets">{t.consentBody.map((p) => <li key={p}>{p}</li>)}</ul>
        <p className="muted small">{t.consentLaw}</p>
      </details>
      <LegalLinks />
      <p className="muted small app-version">crosslah v{APP_VERSION} · {APP_COMMIT}</p>
    </div>
  );
}
