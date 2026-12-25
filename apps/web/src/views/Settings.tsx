// Settings tab: location sharing (a real switch), appearance, help and feedback, and the about pages.
import { LANG_OPTIONS } from './DirHint';
import { useState } from 'react';
import type { Lang } from '../lib/i18n';
import { useApp, type ThemePref } from '../lib/store';
import { CROSSING_WORDS } from '../lib/i18n-crossing';
import { Pills, Switch } from '../ui';
import { APP_COMMIT, APP_VERSION } from '../lib/update';
import type { ShareStatus } from '../tracker/sharing';

const CHEV = <svg className="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>;

function Row({ href, children }: { href: string; children: string }) {
  return <li><a className="set-link" href={href}>{children}{CHEV}</a></li>;
}

export default function Settings({ share, onShare, onPause, onRenewId, onInstall }: { share: ShareStatus; onShare: () => void; onPause: () => void; onRenewId: () => Promise<boolean>; onInstall: (() => void) | null }) {
  const { t, themePref, setThemePref, lang, setLang, autoDir, setAutoDir } = useApp();
  const cw = CROSSING_WORDS[lang];
  const [renew, setRenew] = useState<'idle' | 'busy' | 'done' | 'fail'>('idle');
  const doRenew = async () => {
    setRenew('busy');
    setRenew((await onRenewId().catch(() => false)) ? 'done' : 'fail');
  };
  // on at once, while the check runs in the background; it goes back to off, with why, if that fails
  const on = share.state === 'on' || share.state === 'verifying';
  const status = share.state === 'verifying' ? t.verifying : on ? t.sharing : share.state === 'paused' ? t.paused : t.shareOff;

  return (
    <div className="view settings">
      <h1 className="view-h">{t.settings}</h1>

      <section aria-labelledby="set-look">
        <h2 id="set-look" className="set-h">{t.appearanceH}</h2>
        <div className="set-card">
          <div className="set-field">
            <span id="set-theme">{t.theme}</span>
            <Pills<ThemePref> label={t.theme} value={themePref} onChange={setThemePref}
              options={[{ v: 'system', label: t.themeSystem }, { v: 'light', label: t.themeLight }, { v: 'dark', label: t.themeDark }]} />
          </div>
          <div className="set-field">
            <span id="set-lang">{t.language}</span>
            <Pills<Lang> label={t.language} value={lang} onChange={setLang}
              options={LANG_OPTIONS} />
          </div>
        </div>
      </section>

      <section aria-labelledby="set-priv">
        <h2 id="set-priv" className="set-h">{t.privacyH}</h2>
        <div className="set-card">
          <div className="set-row">
            <div className="set-row-text">
              <span id="set-share" className="set-row-label">{t.locSharing}</span>
              <span className={`set-state${on ? ' on' : ''}`} role="status">{status}</span>
            </div>
            <Switch on={on} label={t.locSharing} describedBy="set-share-note" onChange={(v) => (v ? onShare() : onPause())} />
          </div>
          {share.state === 'denied' ? <p className="banner" role="alert">{t.denied}</p> : null}
          {share.state === 'error' || share.state === 'unsupported' ? <p className="banner" role="alert">{t.sessionFailed}</p> : null}
          <p id="set-share-note" className="muted small">{t.helpShareNote}</p>
          <p className="small share-new">{cw.shareNew}</p>
          <div className="set-row set-sep">
            <div className="set-row-text"><span id="set-autodir" className="set-row-label">{cw.autoDirSetting}</span></div>
            <Switch on={autoDir} label={cw.autoDirSetting} describedBy="set-autodir-note" onChange={setAutoDir} />
          </div>
          <p id="set-autodir-note" className="muted small">{cw.autoDirSettingNote}</p>
          {share.pending ? <p className="muted small">{share.pending} {t.pending}</p> : null}
          <details className="fold">
            <summary>{t.firstMore}</summary>
            <ul className="muted small bullets">{t.consentBody.map((p) => <li key={p}>{p}</li>)}</ul>
            <h3 className="chart-h">{t.newId}</h3>
            <p className="muted small">{t.newIdNote}</p>
            <button className="btn ghost" type="button" onClick={doRenew} disabled={renew === 'busy'}>{renew === 'busy' ? '…' : t.newId}</button>
            <p className="small" role="status">{renew === 'done' ? t.newIdDone : renew === 'fail' ? t.newIdFail : ''}</p>
            <p className="muted small">{t.consentLaw}</p>
          </details>
        </div>
      </section>

      <section aria-labelledby="set-help">
        <h2 id="set-help" className="set-h">{t.helpH}</h2>
        <ul className="set-card set-list">
          {onInstall ? <li><button type="button" className="set-link" onClick={onInstall}>{t.installRow}{CHEV}</button></li> : null}
          <Row href="#/feedback">{t.feedbackLink}</Row>
          <Row href="#/how">{t.howLink}</Row>
          <Row href="#/alerts">{t.alertsH}</Row>
        </ul>
      </section>

      <section aria-labelledby="set-about">
        <h2 id="set-about" className="set-h">{t.aboutH}</h2>
        <ul className="set-card set-list">
          <Row href="#/privacy">{t.privacyLink}</Row>
          <Row href="#/terms">{t.termsLink}</Row>
          <Row href="#/credits">{t.creditsLink}</Row>
        </ul>
      </section>

      <p className="muted small app-version">crosslah! v{APP_VERSION} · {APP_COMMIT}</p>
    </div>
  );
}
