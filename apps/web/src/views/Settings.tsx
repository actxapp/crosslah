// Settings tab: location sharing (a real switch), appearance, help and feedback, and the about pages.
import { LANG_OPTIONS } from './DirHint';
import { useState, type KeyboardEvent, type ReactNode } from 'react';
import type { Lang } from '../lib/i18n';
import { useApp, type ThemePref } from '../lib/store';
import { CROSSING_WORDS } from '../lib/i18n-crossing';
import { LOOK_WORDS } from '../lib/i18n-looks';
import { LOOK_IDS, TAB_PREFS, type LookId, type TabPref } from '../lib/looks';
import { LookPic, TabPic } from '../looks/pictures';
import { Ico } from './QuickButtons';
import { Pills, Switch, PageTitle } from '../ui';
import { APP_COMMIT, APP_VERSION } from '../lib/update';
import type { ShareStatus } from '../tracker/sharing';

const CHEV = <svg className="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>;

function Row({ href, children }: { href: string; children: string }) {
  return <li><a className="set-link" href={href}>{children}{CHEV}</a></li>;
}

/** one choice out of a few, each with a picture: arrow keys move through them, a tick marks the one that is on */
function Picks<V extends string>({ label, value, options, onPick, className, busy }: { label: string; value: V; options: { v: V; name: string; pic?: ReactNode }[]; onPick: (v: V) => void; className: string; busy?: V | null }) {
  const keys = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const all = [...e.currentTarget.querySelectorAll('button')], k = (all.indexOf(document.activeElement as HTMLButtonElement) + step + all.length) % all.length;
    all[k].focus();
    onPick(options[k].v);
  };
  return (
    <div className={`picks ${className}`} role="radiogroup" aria-label={label} onKeyDown={keys}>
      {options.map((o) => (
        <button key={o.v} type="button" role="radio" className={`pick-${o.v}`} aria-checked={o.v === value} aria-busy={o.v === busy || undefined} tabIndex={o.v === value ? 0 : -1} onClick={() => onPick(o.v)}>
          {o.pic}
          <span>{o.v === value ? <Ico k="check" /> : null}{o.name}</span>
        </button>
      ))}
    </div>
  );
}

export default function Settings({ share, onShare, onPause, onRenewId, onInstall }: { share: ShareStatus; onShare: () => void; onPause: () => void; onRenewId: () => Promise<boolean>; onInstall: (() => void) | null }) {
  const { t, themePref, setThemePref, lang, setLang, autoDir, setAutoDir, look, setLook, lookBusy, lookFailed, tabs, setTabs } = useApp();
  const cw = CROSSING_WORDS[lang], lw = LOOK_WORDS[lang];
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
      <PageTitle k="set">{t.settings}</PageTitle>

      <section aria-labelledby="set-look">
        <h2 id="set-look" className="set-h">{t.appearanceH}</h2>
        <div className="set-card">
          <div className="set-field">
            <span>{lw.lookH}</span>
            <Picks<LookId> className="looks" label={lw.lookH} value={look} busy={lookBusy} onPick={setLook} options={LOOK_IDS.map((v) => ({ v, name: lw.looks[v], pic: <LookPic id={v} /> }))} />
            <p className="small look-say" role="status">{lookBusy ? `${lw.loading}: ${lw.looks[lookBusy]}` : lookFailed ? lw.fail : ''}</p>
          </div>
          <div className="set-field">
            <span id="set-theme">{lw.modeH}</span>
            <Pills<ThemePref> label={lw.modeH} value={themePref} onChange={setThemePref}
              options={[{ v: 'system', label: t.themeSystem }, { v: 'light', label: t.themeLight }, { v: 'dark', label: t.themeDark }]} />
          </div>
          <div className="set-field">
            <span id="set-lang">{t.language}</span>
            <Pills<Lang> label={t.language} value={lang} onChange={setLang}
              options={LANG_OPTIONS} />
          </div>
          <div className="set-field">
            <span>{lw.tabsH}</span>
            <Picks<TabPref> className="tab-picks" label={lw.tabsH} value={tabs} onPick={setTabs} options={TAB_PREFS.map((v) => ({ v, name: lw.tabs[v], pic: v === 'look' ? null : <TabPic id={v} /> }))} />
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
