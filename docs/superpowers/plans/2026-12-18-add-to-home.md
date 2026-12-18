# Add to home screen Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Invite each device once to add crosslah to its home screen, with a Settings row to do it any time.

**Architecture:**
- The rules live in pure functions in `lib/install.ts`: which way this device can install, and whether to invite now. They are unit-tested.
- `beforeinstallprompt` is caught in `main.tsx` before React mounts.
- One `InstallSheet` component serves both the invite and Settings.
- `App.tsx` owns when it opens, and the short "in Settings" note.

**Tech Stack:** React + TypeScript (Vite), vitest. No new dependencies.

**Spec:** docs/superpowers/specs/2026-12-18-add-to-home-design.md

## Global Constraints
- The brand is always lower-case "crosslah".
- Text in en, ms, zh, ta.
- One popup per visit: never in a visit where the location popup showed, and never over an open `<dialog>`.
- A single device flag, `bp.install` (true once asked), is never sent anywhere.
- No reminders after a refusal. The note lasts about 5 s.
- Respect reduced motion. Esc closes the popup, and focus returns afterwards.

## Review Focus
- An iPad in desktop mode reports itself as "Macintosh". With touch it must be treated as `ios`, not `mac-safari`. A test pins this.
- An Instagram or Facebook browser on iPhone must get `inapp`, not `ios`. A test pins this.
- Opened from the installed app (standalone): no popup and no Settings row. A test pins this.
- Chrome's install box dismissed: counts as a refusal, so the note shows. This needs a manual check.
- The install event comes late (after the invite opened with the menu hint): the sheet must switch to the Add button. `way` is read on every render.

---

### Task 1: Install rules (`apps/web/src/lib/install.ts`)

**Interfaces:**
- Produces:
  - `type InstallWay = 'installed' | 'prompt' | 'ios' | 'inapp' | 'android-menu' | 'mac-safari' | 'none'`
  - `installWay(ua: string, o: { canPrompt: boolean; standalone: boolean; touch: number }): InstallWay`
  - `shouldInvite(o: { asked: boolean; way: InstallWay; otherPopupThisVisit: boolean; home: boolean; ready: boolean }): boolean`
  - `listenInstall(): void`
  - `canPrompt(): boolean`
  - `promptInstall(): Promise<'accepted' | 'dismissed' | 'unavailable'>`
  - `onInstallChange(fn: () => void): () => void`
  - `isStandalone(): boolean`

- [ ] **Step 1: Write failing tests** in `install.test.ts`. Use real UAs. The order of checks is installed → inapp → prompt → ios → android-menu → mac-safari → none.
  - standalone → `installed`
  - iPhone Instagram UA → `inapp`
  - Android Chrome with canPrompt → `prompt`
  - iPhone Safari, and iPhone CriOS → `ios`
  - Macintosh Safari with touch 5 → `ios`
  - Macintosh Safari 17 with touch 0 → `mac-safari`
  - Android Firefox → `android-menu`
  - desktop Firefox → `none`
  - desktop Chrome without the install event → `none`
  - `shouldInvite`: true only when every condition holds, and false for each one flipped. It is false for `installed` and for `none`.
- [ ] **Step 2: Run** `npx vitest run src/lib/install.test.ts`. Expected: FAIL (module missing).
- [ ] **Step 3: Implement.**
  - The in-app regex: `/FBAN|FBAV|FB_IAB|Instagram|Line\/|Telegram|MicroMessenger|TikTok|musical_ly|Snapchat|; wv\)/i`.
  - Mac Safari means: Macintosh + `Version/(\d+)` ≥ 17 + no Chrome, Chromium, Edg or Firefox.
  - `listenInstall` keeps the `beforeinstallprompt` event (with `preventDefault`) and clears it on `appinstalled`, notifying listeners both times.
- [ ] **Step 4: Run.** Expected: PASS.

### Task 2: Sheet, App wiring, Settings row, text

**Files:**
- Create `views/InstallSheet.tsx`.
- Modify `main.tsx` (call `listenInstall()`), `App.tsx`, `views/Settings.tsx`, `lib/i18n.ts` and `styles.css`.

**Interfaces:**
- `InstallSheet({ way, from, onClose }: { way: InstallWay; from: 'invite' | 'settings'; onClose: (r: 'added' | 'refused' | 'gotit') => void })`
- Settings gains the prop `onInstall: () => void`.
- Text keys:
  - `installH`, `installBody`, `installAdd`, `installIos1`, `installIos2`, `installGotIt`, `installInapp`, `installCopy`, `installCopied`, `installAndroid`, `installMac`, `installNone`, `installNote`, `installRow`
  - `notNow` already exists.

- [ ] **Step 1:** The sheet reuses the `.consent.first` card look, under the class `install`.
  - It is `role="dialog"` with `aria-labelledby`, and gets focus on open. Esc means refused.
  - `prompt`: Add calls `promptInstall()`. `accepted` → `added`; `dismissed` → `refused`.
- [ ] **Step 2:** App opens it as follows.
  - The invite opens 2.5 s after `shouldInvite` turns true. At that moment it checks there is no `dialog[open]`, and sets `bp.install` when it opens.
  - `otherPopupThisVisit` is the location popup's state when the page first opened (or its open state now).
  - `refused` from the invite shows the note (a link to `#/settings`) for 5 s.
- [ ] **Step 3:** In Settings, the Help section starts with a button row `installRow`, hidden when the way is `installed`.
- [ ] **Step 4:** Run tsc, vitest and the build, then check it in the browser: the iPhone UA, the Android UA, the note after Not now, and the Settings row.
